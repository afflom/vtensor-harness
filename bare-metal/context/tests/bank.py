"""Independent ABI oracle for both physical projections, including bad counts."""
from pathlib import Path
import struct
import subprocess
import sys
from models import base
from board import RAM, ALIGNMENT
from topology import resolve_bank, encode

word=struct.Struct('<Q')
maximum=(1 << (word.size*8))-1
pack=word.pack


def case(origin,limit,stride,config,ids,devices,payload):
    index=origin+word.size
    topo=index+len(config)
    start=topo+word.size
    bus=start+word.size*len(ids)
    first=bus+word.size
    tail=first+len(devices)
    body=tail+word.size
    end=body+len(payload)
    aligned=(end+ALIGNMENT-1)//ALIGNMENT*ALIGNMENT
    floor=aligned+(len(ids)-1)*stride
    topology=pack(len(ids))+b''.join(map(pack,ids))+pack(len(devices))+devices
    raw=pack(limit)+config+topology+pack(len(payload))+payload
    fields=dict(end=limit,configuration=config,affinities=ids,devices=devices,payload=payload)
    chunks=[x for section in ['limit','configuration','topology','length','payload']
            for x in encode(section,fields)]
    if b''.join(chunks)!=raw:
        raise ValueError('incorrect serialization')
    expected=[index,topo,start,bus,first,tail,body,end,end,aligned,floor]
    return chunks,expected


def trials():
    # Sweep all alignment residues, exact capacity, and one byte of slack.
    for n in range(ALIGNMENT):
        for cpus in [0,1,2,ALIGNMENT]:
            config=bytes(n)
            ids=list(range(cpus))
            devices=bytes(ALIGNMENT-n)
            payload=bytes(n)
            stride=ALIGNMENT*(n+1)
            spec=(stride,config,ids,devices,payload)
            _,bounds=case(RAM,maximum,*spec)
            for limit in {bounds[-1],bounds[-1]+1,maximum,*bounds[:-1]}:
                chunks,expected=case(RAM,limit,*spec)
                yield RAM,limit,len(config),stride,chunks,expected if cpus and limit>expected[-1] else None
    # Interrupt every word read. Keep the header authoritative and bound
    # count arithmetic independently of any physical allocation.
    limit=RAM+maximum//2
    stride=ALIGNMENT
    chunks,bounds=case(RAM,limit,stride,b'', [0,1],b'xyz',b'')
    raw=b''.join(chunks)
    for stop in range(word.size,len(raw)):
        yield RAM,limit,0,stride,[raw[:stop]],None
    for idx in [2,4,6]:
        altered=bytearray(raw)
        word.pack_into(altered,bounds[idx]-RAM-word.size,maximum)
        yield RAM,limit,0,stride,[altered],None
    yield RAM,limit,maximum,stride,[raw],None
    yield RAM,limit,0,maximum,[raw],None
    yield maximum-word.size+1,maximum,0,stride,[pack(maximum)],None
    # The last address fits, but rounding to stack alignment overflows.
    origin=maximum-len(raw)
    yield origin,maximum,0,stride,[pack(maximum)+raw[word.size:]],None


def main(program):
    records=[]
    expected=[]
    for origin,limit,config,stride,chunks,answer in trials():
        try:
            value=resolve_bank(origin,limit,stride,config,chunks)
            exposed=[n for name in ['configuration','affinities','devices','payload'] for n in value[name]]
            exposed.extend(value[name] for name in ['input','secondary','heap'])
        except ValueError:
            exposed=None
        if exposed!=answer:
            raise ValueError(('host disagreement',len(records),answer,exposed))
        records.append(' '.join(map(str,[origin,limit,config,stride,*b''.join(chunks)])))
        expected.append('refused' if answer is None else ' '.join(map(str,answer)))
    actual=subprocess.check_output([program],input='\n'.join(records)+'\n',text=True).splitlines()
    for i,(a,b) in enumerate(zip(expected,actual,strict=True)):
        if a!=b:
            raise ValueError(('guest disagreement',i,a,b))
    print('Matched',len(records),'physical grants including',expected.count('refused'),'refusals')


if __name__=='__main__':
    main(sys.argv[1])
