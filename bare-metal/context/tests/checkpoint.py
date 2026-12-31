"""Read the firmware's saved state independently and reconstruct the admitted prefix."""
from pathlib import Path
import sys,struct,re
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'system'))
from volume import FOOTER,MAGIC,aligned
import json
spec=json.loads((root/'.local/operands.json').read_text())['parameters']
stages=json.loads((root/'.local/system/stages.json').read_text())
width=spec['attention']['groups']*spec['attention']['d']*2

def packed(n):return struct.pack('<Q',n)
def need(test):
    if not test:raise ValueError('checkpoint disagrees with independent decoder')
class Reader:
    def __init__(self,b):self.b=memoryview(b)
    def take(self,n):
        need(0<=n<=len(self.b))
        first,self.b=self.b[:n],self.b[n:]
        return first
    def word(self):return struct.unpack('<Q',self.take(8))[0]
    def addr(self):
        addr=self.word()
        self.take(32)
        return addr
    def vec(self,unit):
        n=self.word()
        return packed(n)+self.take(n*unit)
    def end(self):need(not self.b)

def check(path,trace=None,extents=None):
    disk=path.read_bytes()
    tag,off,n,_=FOOTER.unpack(disk[-FOOTER.size:])
    need(tag==MAGIC)
    received=aligned(n)
    head=Reader(disk[off:off+n])
    admission=head.take(32).hex()
    receipt=json.loads((root/'.local/system/continuation.json').read_text())
    need('blake3:'+admission==receipt['continuation'])
    producer=head.take(32).hex()
    need('blake3:'+producer==receipt['surfaceId'])
    out=bytearray((root/'.local/system/root').read_bytes())
    ids=head.vec(8)
    out.extend(ids)
    positions=len(ids)//8-1
    need(head.word()==0)
    groups=[]
    for stage in stages:
        length=head.word()
        received+=aligned(length)
        addr=head.addr()
        s=Reader(disk[addr:addr+length])
        out.extend(s.vec(4))
        out.extend(s.vec(4))
        for _ in range(3):
            rows=s.word()
            out.extend(packed(rows))
            for _ in range(rows):out.extend(s.vec(4))
        need(s.word()==0)
        count=s.word()
        need(count==(0 if stage['recurrent'] else positions))
        group=max(1,spec['compression'][stage['layer']])
        data=bytearray()
        for _ in range(count//group):
            start=s.addr()
            if extents is not None:extents.append((start,2*width*group))
            groups.append(start)
            data.extend(disk[start:start+2*width*group])
        data.extend(s.take(count%group*2*width))
        for i in (0,1):
            out.extend(packed(count))
            for pos in range(count):
                out.extend(packed(width//2))
                a=(2*pos+i)*width
                out.extend(data[a:a+width])
        s.end()
        if extents is not None:extents.append((addr,length))
    head.end()
    if extents is not None:extents.append((off,n))
    need(out==(root/'.local/prefix.bin').read_bytes())
    if trace:
        need(re.findall(r'^HISTORY reads (\d+) writes 0 received (\d+) sent 0 ', trace.read_text(), re.M)
             ==[(str(len(stages)+1),str(received))])
    print('Exact prefix round trip:',positions,'positions,',len(out),'bytes,',len(stages),'layers. Admission',admission)

    return groups

if __name__=='__main__':check(*map(Path,sys.argv[1:]))
