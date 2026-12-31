"""Boot a diskless ELF with one invalid physical grant at a time."""
from hashlib import sha256
from pathlib import Path
import json
import os
import re
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory

from models import machine
from board import PROFILE
from placement import check
from streaming import geometry

word=struct.Struct('<Q')
maximum=(1 << (word.size*8))-1


def challenges(record):
    events=record['events']
    start,stride=check('\n'.join(events))
    _,stop,_,heap,limit=map(int,events[0].split()[2::2])
    ram,cpus=geometry(record)
    if (ram!=limit-PROFILE['memory']['ram'] or
            events[1]!=f'TEAM cpus {cpus} stack_bytes {stride}'):
        raise ValueError('wrong machine grant')
    # The standalone application has no external configuration.
    width=start+word.size
    bus=width+word.size*(1+cpus)
    payload=stop-word.size
    if not bus+word.size<=payload or not stop<=heap<limit:
        raise ValueError('invalid independent layout')
    cases={}
    for field,location in [('bound',start),('lanes',width),('devices',bus),('payload',payload)]:
        cases[field+'.short']=(start,location+word.size-1)
        if location!=start:
            cases[field+'.overflow']=(location,maximum)
    cases['lanes.empty']=(width,0)
    cases['heap.empty']=(start,heap)
    return start,stop,cases


def run(record,elf):
    original=elf.read_bytes()
    if sha256(original).hexdigest()!=record['sha256']:
        raise ValueError('wrong guest')
    start,stop,cases=challenges(record)
    table,=word.unpack_from(original,32)
    size,count=struct.unpack_from('<HH',original,54)
    kind,flags,offset,va,pa,used,memory,_=struct.unpack_from('<II6Q',original,table+(count-1)*size)
    if (kind,flags,va,pa,used,memory)!=(1,4,start,start,stop-start,stop-start) or offset+used!=len(original):
        raise ValueError('unsealed load')
    ram,_=geometry(record)
    with TemporaryDirectory() as tmp:
        command,_=machine(['qemu-system-aarch64'],os.environ.copy(),tmp,ram>>20)
    command+=['-chardev','stdio,id=board,signal=off','-serial','chardev:board','-kernel','prism-linear.elf']
    if record['launch']!=command:
        raise ValueError('unknown physical grant')
    results={}
    for name,(where,value) in cases.items():
        changed=bytearray(original)
        word.pack_into(changed,offset+where-start,value)
        if changed==original:
            raise ValueError('omitted mutation')
        with TemporaryDirectory() as tmp:
            target=Path(tmp)/command[-1]
            target.write_bytes(changed)
            with subprocess.Popen(command,cwd=tmp,stdin=subprocess.PIPE,stdout=subprocess.PIPE) as proc:
                try:
                    first=proc.stdout.readline().decode().strip()
                finally:
                    proc.terminate()
            if list(Path(tmp).iterdir())!=[target] or target.read_bytes()!=changed:
                raise ValueError('unexpected storage effect')
        results[name]=dict(address=where,value=str(value),first=first,image=sha256(changed).hexdigest())
    return dict(source=record['sha256'],results=results)


def verify(record,evidence):
    _,_,cases=challenges(record)
    results=evidence['results']
    if evidence['source']!=record['sha256'] or set(results)!=set(cases):
        raise ValueError('incomplete boot evidence')
    unique={record['sha256']}
    for name,(where,value) in cases.items():
        row=results[name]
        image=row['image']
        if ((row['address'],row['value'])!=(where,str(value))
                or row['first']!=PROFILE['fault']+' invalid boot bank'
                or not re.fullmatch('[0-9a-f]{64}',image) or image in unique):
            raise ValueError((name,'unverified rejection',row))
        unique.add(image)
    print('Refused',len(cases),'invalid boot grants before device and application publication')


if __name__=='__main__':
    directory=Path(sys.argv[1])
    record=json.loads((directory/'diskless.json').read_bytes())
    output=directory/'bank-refusals.json'
    if len(sys.argv)==3:
        proof=run(record,Path(sys.argv[2]))
        verify(record,proof)
        with output.open('x') as target:
            print(json.dumps(proof,indent=2),file=target)
    else:
        verify(record,json.loads(output.read_bytes()))
