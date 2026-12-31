"""Recover the guest's read-only ownership quotient from the linked ELF."""
from bisect import bisect_right
from hashlib import sha256
import json
from pathlib import Path
import re
import struct
from subprocess import check_output
import sys


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(stops, width, payload):
    # Independent of the compiler's adjacent-stop test. A bucket is exact
    # iff its first and last addresses differ by at most one rank.
    require(stops and stops == sorted(set(stops)) and stops[0] > 0, 'unordered bounds')
    # A singleton admits one slot at the widest shift in the target ABI.
    # The checkpoint length alone cannot determine that shift.
    bits = struct.calcsize('<Q') * 8
    require(stops[-1].bit_length() <= bits and width > 0, 'invalid address domain')
    stride = 1 << (bits-1)
    while True:
        # Finer shifts can only increase the required space.
        require(-(-stops[-1]//stride)*width <= len(payload), 'short ownership directory')
        origins = range(0, stops[-1], stride)
        if all(bisect_right(stops, x+stride-1)-bisect_right(stops, x) <= 1 for x in origins):
            break
        stride //= 2
    require(len(payload) == len(origins)*width, 'unexpected physical size')
    for j, x in enumerate(origins):
        index = int.from_bytes(payload[j*width:(j+1)*width], 'little')
        require(index == bisect_right(stops,x), 'foreign origin')
        # Both functions are monotone, have the same origin and can only
        # advance at this same exclusive stop. This covers every byte.
        for at in (x, x+stride-1):
            require(index+int(stops[index]<=at) == bisect_right(stops,at), 'lost ownership transition')
    return stride


def linked(image):
    data=image.read_bytes()
    end,=struct.unpack_from('<Q',data,40)
    size,total=struct.unpack_from('<HH',data,58)
    end+=size*total
    magic,length=struct.unpack_from('<8sI',data,end)
    require(magic==b'PRISMIMG','wrong ELF descriptor')
    begin=end+struct.calcsize('<8sI')
    info=json.loads(data[begin:begin+length])
    runs=info['shared']
    page=info['page']
    limit=-(-info['length']//page)
    previous=-1
    for first,last in runs:
        require(previous<first<last<=limit,'invalid physical grant')
        previous=last
    table=check_output(['nm','-SC',image],text=True)
    (v,n),=re.findall(r'^([0-9a-f]+) ([0-9a-f]+) r \S+::mapping::DIRECTORY$',table,re.M)
    address,length=int(v,16),int(n,16)
    loads=[line.split() for line in check_output(['readelf','-lW',image],text=True).splitlines()
           if line.strip().startswith('LOAD ')]
    owner,=[s for s in loads if int(s[2],16)<address+length and address<int(s[2],16)+int(s[5],16)]
    offset,base,physical,size=map(lambda s:int(s,16),owner[1:5])
    require(owner[6:-1]==['R'] and physical==base<=address and address+length<=base+size,
            'unbound directory placement')
    start=offset+address-base
    directory=data[start:start+length]
    width=next(struct.calcsize(t) for t in ('<B','<H','<I','<Q')
               if len(runs)<=1<<(struct.calcsize(t)*8))
    stops=[j*page for _,j in runs]
    stride=verify(stops,width,directory)
    # Recover physical consumers from the linked text. This accounts for
    # direct address materializations, not for all possible dynamic reads.
    from objects import Elf
    _,base,text=Elf(data,2).text()
    sites=[]
    for index,(word,) in enumerate(struct.iter_unpack('<I',text)):
        if word & 0x9f000000 != 0x10000000:  # A64 ADR
            continue
        upper=(word>>5)&0x7ffff
        if upper & (1<<18):
            upper-=1<<19
        target=base+index*4+upper*4+((word>>29)&3)
        if target==address:
            sites.append([base+index*4,word])
    result=dict(references=sites,image=sha256(data).hexdigest(),address=address,bytes=length,width=width,
                page=page,limit=limit,runs=runs,stride=stride,sha256=sha256(directory).hexdigest())
    return result


def reconstruct(issued):
    """Recreate the expected bytes at all linked coordinates during offline replay."""
    stride=issued['stride']
    width=issued['width']
    page=issued['page']
    stops=[]
    previous=-1
    for lo,hi in issued['runs']:
        require(previous<lo<hi<=issued['limit'],'overlap or unbound range')
        previous=hi
        stops.append(hi*page)
    minimal=next(struct.calcsize(t) for t in ('<B','<H','<I','<Q')
                 if len(stops)<=1<<(struct.calcsize(t)*8))
    require(width==minimal and stride>0 and stride & (stride-1)==0 and page>0,'invalid radix')
    require(issued['bytes']==-(-stops[-1]//stride)*width,'incomplete ownership grant')
    payload=b''.join(bisect_right(stops,i).to_bytes(width,'little') for i in range(0,stops[-1],stride))
    require(sha256(payload).hexdigest()==issued['sha256'] and verify(stops,width,payload)==stride,
            'different linked quotient')


def reconcile(issued, readiness, footprint):
    reconstruct(issued)
    page=issued['page']
    require(footprint['checkpoint']['pages']==issued['limit'] and
            footprint['pageBytes']==page==readiness['pageBytes'], 'different extent domain')
    authority=sha256(readiness['image'].encode('ascii')+struct.pack('<Q',page))
    for span in issued['runs']:
        authority.update(struct.pack('<QQ',*span))
    require(authority.hexdigest()==readiness['seal'],'directory outside sealed authority')


def differential(issued):
    """Instantiate the exact Rust selector and compare it to the independent ELF inverse."""
    from tempfile import TemporaryDirectory
    from subprocess import run
    root=Path(__file__).resolve().parents[1]
    width=issued['width']
    page=issued['page']
    address=0
    runs=[]
    for first,last in issued['runs']:
        runs.append((first*page,last*page,address))
        address+=(last-first)*page
    with TemporaryDirectory() as tmp:
        trial=Path(tmp)/'trial'
        source=(root/'src/mapping.rs').read_bytes()
        declarations=(f'\ntype RomRank=u{width*8};\n'
                      f'static ROM_INTERVALS:&[Extent]=&{runs};\n').encode()
        oracle=(root/'tests/rank-oracle.rs').read_bytes()
        run(['rustc','--edition=2021','-Dwarnings','-O','-Coverflow-checks=yes','-o',trial,'-'],
            input=source+declarations+oracle,check=True)
        output=check_output([trial])
    shift,=struct.unpack_from('<I',output)
    require(issued['stride']==1<<shift and sha256(output[4:]).hexdigest()==issued['sha256'],
            'different executable quotient')


if __name__=='__main__':
    if len(sys.argv)==3 and sys.argv[1]=='--challenge':
        issued=json.loads(Path(sys.argv[2]).read_bytes())
        reconstruct(issued)
        differential(issued)
        print('Matched every extent and radix boundary against the ordered predecessor')
        sys.exit(0)
    print(json.dumps(linked(Path(sys.argv[1])),indent=2))
