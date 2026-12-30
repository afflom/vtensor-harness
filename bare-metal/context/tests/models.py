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
from placement import exercise, check, symbol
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
    return dict(cpus=width,engaged=[j[0] for j in joins],results=got,shutdown=lines[-1])


if __name__=='__main__':
    ram=int(sys.argv[1])
    with tempfile.TemporaryDirectory() as tmp:
        # Use the same machine description as the runtime. An unrelated
        # device completion must never satisfy a worker wait.
        _, topology = machine(['qemu-system-aarch64'], os.environ.copy(), tmp, ram)
        _, devices = hardware((Path(tmp)/'hardware.dtb').read_bytes())
        notifications = Path(tmp)/'notifications.elf'
        model.build(base/'tests/notifications.rs', notifications)
        trace = list(model.run(notifications, ram, devices[:struct.calcsize('<Q')], []))
        if trace.count('SETTLED device then worker') != 1 or trace[-1]!='DONE requests 0 state Cold':
            raise ValueError('notification did not settle at its owner')
        print('Verified independent device and worker notifications')
        image=Path(tmp)/'linear.elf'
        model.build(base/'examples/linear.rs',image,observation=('linear','matrix','output'),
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
