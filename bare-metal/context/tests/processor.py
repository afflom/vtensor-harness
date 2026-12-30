"""Reconstruct the A64 processor receipt and exercise the binary gate."""
import argparse
import json
import re
import struct
from collections import Counter
import sys
from hashlib import sha256
from pathlib import Path

from placement import symbol

base = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(base/'system'))
from board import PROFILE,placement
from entry import symbols,verify
from instructions import decode


def inventory(elf,text,begin):
    # Inspect all other text for privileged/system encodings. These sites
    # are explicitly outside the entry proof. Timers, interrupt handling
    # and DMA ordering are still part of the trusted physical substrate.
    ph,=struct.unpack_from('<Q',elf,32)
    count,=struct.unpack_from('<H',elf,56)
    spans=[struct.unpack_from('<II6Q',elf,ph+i*56) for i in range(count)]
    executable=[(r[2],r[5]) for r in spans if r[0]==1 and r[1]&1]
    if executable!=[(text[4],text[5])]:
        raise ValueError('unaccounted executable region')
    code=bytes(elf[begin:text[4]+text[5]])
    by_effect=Counter()
    with decode() as disassemble:
        for i,((word,),operation) in enumerate(zip(struct.iter_unpack('<I',code),
                disassemble(code,text[3]+begin-text[4]),strict=True)):
            name,*args=operation.split()
            if word>>24 not in (0xd4,0xd5) and name not in ('eret','eretaa','eretab','drps'):
                continue
            fields=[arg.strip(',') for arg in args if not re.fullmatch(r'x(?:[0-9]+|zr),?',arg)]
            effect=' '.join([name,*fields])
            if name=='hvc' or 'CPACR_EL1' in fields or 'MPIDR_EL1' in fields:
                raise ValueError(('second processor authority',begin+i*4,operation))
            by_effect[effect]+=1
    return dict(bytes=len(code),sha256=sha256(code).hexdigest(),
                systemSites=dict(sorted(by_effect.items())))


def audit(path):
    data=bytearray(path.read_bytes())
    layout=placement(data)
    if symbol(path)!=layout:
        raise ValueError('independent bank/stack mismatch')
    result=verify(data,PROFILE,layout)
    origin,funcs,text,_=symbols(data)
    addresses=[]
    with decode() as disassemble:
        for name,record in result['functions'].items():
            va,n=funcs[name]
            offset=text[4]+va-text[3]
            code=bytes(data[offset:offset+n])
            instructions=list(disassemble(code,va))
            if len(instructions)!=record['instructions']:
                raise ValueError('independent instruction count')
            record['operations']=[s.split()[0] for s in instructions]
            addresses.extend(range(offset,offset+n))
    pool=(max(addresses)+8)&~7
    addresses.extend(range(pool,pool+result['literalBytes']))
    outside=inventory(data,text,addresses[-1]+1)
    # A valid entry cannot authorize additional hypercalls or a later
    # overwrite of the CPU access register elsewhere in executable text.
    offset=addresses[-1]+1
    original=data[offset:offset+4]
    for word in (0xd4000002,0xd5181040,0xd53800a0):
        data[offset:offset+4]=struct.pack('<I',word)
        try:
            inventory(data,text,offset)
        except ValueError as error:
            if 'second processor authority' not in str(error):
                raise
        else:
            raise ValueError('undisclosed processor operation accepted')
        finally:
            data[offset:offset+4]=original
    # Include every bit of every instruction and relocated data word, even
    # if the changed code would have the same output in the smoke test.
    for index in addresses:
        for bit in range(8):
            data[index]^=1<<bit
            try:
                verify(data,PROFILE,layout)
            except ValueError:
                pass
            else:
                raise ValueError(('undetected entry change',index,bit))
            finally:
                data[index]^=1<<bit
    return dict(firmware=sha256(data).hexdigest(),processor=result,outside=outside,
                bank=layout[0],stack=layout[1],origin=origin,refusals=len(addresses)*8)


def validate(record,firmware):
    proc=record['processor']
    entries=proc['functions']
    total=0
    cursor=record['origin']
    if record['firmware']!=firmware or entries['reset']['address']!=cursor:
        raise ValueError('wrong processor binding')
    if set(entries)!={'reset','prism_worker_boot','prism_receive','prism_transmit',
                       'prism_affinity','prism_halt','prism_on','prism_off','prism_status'}:
        raise ValueError('incomplete processor receipt')
    for e in sorted(entries.values(),key=lambda item:item['address']):
        if (cursor!=e['address'] or len(e['operations'])!=e['instructions'] or
                e['instructions']<=0 or len(bytes.fromhex(e['sha256']))!=sha256().digest_size):
            raise ValueError('wrong code coverage')
        total+=e['instructions']
        cursor+=4*e['instructions']
    if (record['refusals']!=total*32+proc['literalBytes']*8 or proc['zeroBytes']%8
            or proc['literalBytes']<=0 or proc['literalBytes']%8
            or len(bytes.fromhex(proc['literalSha256']))!=sha256().digest_size):
        raise ValueError('inconsistent entry verification')
    print('Verified processor evidence for',total,'instructions and',record['refusals'],'single-bit refusals',file=sys.stderr)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--image',type=Path,default=base/'image/kernel.elf')
    args=parser.parse_args()
    record=audit(args.image)
    validate(record,sha256(args.image.read_bytes()).hexdigest())
    print(json.dumps(record,indent=2))
