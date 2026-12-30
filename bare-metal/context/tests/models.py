"""Boot a separate diskless model and compare every result to independent integer arithmetic."""
from pathlib import Path
import json
import os
import re
import struct
import sys
import tempfile

base = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(base/'system'))
import model
from placement import exercise, check, symbol, ownership
from board import RAM
from topology import hardware, machine, physical_cores


def sample(values, shapes):
    header = len(values)
    data = bytearray(v & 255 for v in values)
    for rows in shapes:
        data.extend(struct.pack('<Q',rows))
        actual = []
        for i in range(rows):
            weights = [(i * 5 + j * 3) % 11 - 5 for j in range(len(values))]
            data.extend(w & 255 for w in weights)
            actual.append(sum(a*b for a,b in zip(weights,values,strict=True)))
        values = actual
    return (header, bytes(data)), f'VALUES {values}'


def verify(path, ram):
    width = physical_cores()
    cases = [
        sample([-1], [1]),
        ((5,b'\xff\x00'), 'REJECT invalid input width'),
        ((1,b'\x01'+struct.pack('<Q',5)+b'\x00'), 'REJECT invalid matrix'),
        sample([3,-2,0,7], [2,1]),
        sample([1,-1,3,-7,0], [17,3,13,2]),
        ((1,b'\x7f'+(struct.pack('<Q',1)+b'\x7f')*10), 'REJECT numerical overflow'),
        sample([(i%17)-8 for i in range(127)], [257,7,1]),
    ]
    lines = list(model.run(path,ram,b'',(frame for frame,_ in cases)))
    check("\n".join(lines), symbol(path))
    got = [s for s in lines if s.startswith(('VALUES ','REJECT '))]
    if got != [s for _,s in cases]:
        raise ValueError((got, cases[-1][1]))
    refusals = [line for line in lines if line.startswith('REFUSAL ')]
    if refusals != ['REFUSAL CancelActive','REFUSAL CancelActive','REFUSAL Reject']:
        raise ValueError(('incorrect failure transitions',refusals))
    joins = [tuple(map(int,m.groups())) for line in lines if
             (m:=re.fullmatch(r'TEAM joined (\d+) worker_batches (\d+) available (\d+)',line))]
    if len(joins)!=len(cases) or lines[-1]!=f'DONE requests {len(cases)} state Cold':
        raise ValueError('lifecycle imbalance')
    for (used,batches,available),demand in zip(joins,[1,1,1,2,17,1,257],strict=True):
        if available!=width or used!=min(width,demand) or (used==1 and batches):
            raise ValueError('unnecessary worker launch or missing workers')
    shutdown = [line for line in lines if line.startswith('TEAM offline ')]
    if shutdown != [f'TEAM offline {max(used for used,_,_ in joins)-1}']:
        raise ValueError('worker lifetime differs from peak demand')
    return dict(ownership=ownership(lines, active=False),cpus=width,engaged=[j[0] for j in joins],results=got,shutdown=lines[-1])


def reject_physical(tree,devices):
    # Alter the real QEMU description before transport or guest launch.
    def refuse(data,cause):
        try:
            hardware(data)
        except ValueError as error:
            if str(error)!=cause:
                raise
        else:
            raise ValueError('incompatible physical domain accepted')
    token=b'arm,armv8-timer'
    refuse(tree.replace(token,b'?'*len(token)),'missing or ambiguous counter domain')
    base,count=struct.unpack_from('<QQ',devices)
    first,size=struct.unpack_from('<QQ',devices,16)
    assert count>0
    region=struct.pack('>QQ',first,size)
    pos=tree.index(region)
    assert tree.count(region)==1 and struct.unpack_from('>Q',tree,pos-16)[0]==base
    for offset,value in [(-8,1),(0,first+1),(8,0)]:
        broken=bytearray(tree)
        struct.pack_into('>Q',broken,pos+offset,value)
        refuse(bytes(broken),'incompatible interrupt controller region')
    ports=list(struct.iter_unpack('<QQQ',devices[16*(count+1):]))
    (a,line,trigger),(b,second,mode)=ports[:2]
    if any(u[1]>=v[1] for u,v in zip(ports,ports[1:])):
        raise ValueError('missing ordinal order')
    one=struct.pack('>III',0,line-32,trigger)
    two=struct.pack('>III',0,second-32,mode)
    address=struct.pack('>Q',a)
    assert tree.count(one)==tree.count(two)==tree.count(address)==1
    refuse(tree.replace(one,two),'ambiguous interrupt ownership')
    refuse(tree.replace(address,struct.pack('>Q',b)),'ambiguous interrupt ownership')
    refuse(tree.replace(address,struct.pack('>Q',a+1)),'unsupported VirtIO interrupt')
    broken=bytearray(tree)
    struct.pack_into('>Q',broken,tree.index(address)+len(address),4)
    refuse(bytes(broken),'unsupported VirtIO interrupt')
    # A different address order must still yield the same ordinal order.
    swapped=bytearray(tree)
    for original,replacement in [(one,two),(two,one)]:
        offset=tree.index(original)
        swapped[offset:offset+len(original)]=replacement
    _,binding=hardware(bytes(swapped))
    actual=list(struct.iter_unpack('<QQQ',binding[16*(count+1):]))
    assert actual==[(b,line,trigger),(a,second,mode),*ports[2:]]
    print('Refused missing timer, undersized distributor, misaligned and empty redistributor')


if __name__=='__main__':
    ram=int(sys.argv[1])
    with tempfile.TemporaryDirectory() as tmp:
        # Use the same machine description as the runtime. An unrelated
        # device completion must never satisfy a worker wait.
        _, topology = machine(['qemu-system-aarch64'], os.environ.copy(), tmp, ram)
        tree=(Path(tmp)/'hardware.dtb').read_bytes()
        _, devices = hardware(tree)
        reject_physical(tree,devices)
        notifications = Path(tmp)/'notifications.elf'
        model.build(notifications, diagnostic=base/'tests/notifications.rs')
        trace = list(model.run(notifications, ram, devices[:struct.calcsize('<Q')], []))
        if trace.count('SETTLED device then worker') != 1 or trace[-1]!='DONE requests 0 state Cold':
            raise ValueError('notification did not settle at its owner')
        lines,ports,used=ownership(trace,active=True)
        _,regions=struct.unpack_from('<QQ',devices)
        assert ports==len(list(struct.iter_unpack('<QQQ',devices[16*(regions+1):])))
        print('Verified independent device and worker notifications')
        image=Path(tmp)/'linear.elf'
        model.build(image,observation=('linear','matrix','output'),
                    model=(base/'examples/linear.json',(base/'examples/linear.kappa').read_text().strip()))
        exercise(image, Path(tmp), topology, RAM+(ram<<20))
        try:
            list(model.run(image,ram,b'wrong config',[]))
        except ValueError as e:
            if str(e)!='model configuration length mismatch':
                raise
        else:
            raise AssertionError('invalid model configuration accepted')
        original=os.sched_getaffinity(0)
        try:
            print(json.dumps(verify(image,ram)))
            if physical_cores()>1:
                os.sched_setaffinity(0,{min(original)})
                print(json.dumps(verify(image,ram)))
        finally:
            os.sched_setaffinity(0,original)
