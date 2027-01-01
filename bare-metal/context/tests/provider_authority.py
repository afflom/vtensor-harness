"""Physical authority for the verifier's loaded-image provider.

The owner is an authenticated immutable ELF snapshot. Its addresses are
guest coordinates. An admitted read or instruction fetch here never grants
a guest access, writable alias, DMA lease, stack or exception return.
"""
from collections import Counter
from contextlib import contextmanager
from hashlib import sha256
import struct
from threading import Lock

from control import WORD
from families import address,require
from instructions import output


class Borrow:
    """Keep derived slices from retaining the backing after release."""
    def __init__(self,view):
        self._view=view

    def __len__(self):
        return len(self._view)

    def __getitem__(self,span):
        result=self._view[span]
        return bytes(result) if isinstance(span,slice) else result

    def matches(self,payload):
        return self._view==payload

    def digest(self):
        return sha256(self._view).hexdigest()

    def check_words(self,words):
        return all(actual==expected for (actual,),expected in
                   zip(struct.iter_unpack('<I',self._view),words,strict=True))


class Image:
    def __init__(self,owner,data,segments):
        require(type(data) is bytes and owner,'mutable or unowned snapshot')
        self.owner=owner
        self._data=data
        self._spans=[]
        self._live=set()
        self._lock=Lock()
        self._uses=Counter()
        self._order=sha256()
        end=0
        for offset,base,size,mode,used in segments:
            require(all(type(n) is int for n in [offset,base,size,used]) and
                    base>=end and size>0 and 0<=used<=size and
                    0<=offset<=len(data)-used and mode in ('RE','R','RW'),
                    'ambiguous physical mapping')
            end=base+size
            require(not used or all(not n or offset+used<=pos or pos+n<=offset
                                    for pos,_,_,_,n in self._spans),'aliased file authority')
            self._spans.append((offset,base,size,mode,used))
        require(self._spans,'empty authority')

    def _locate(self,mode,at,n):
        require(self._data is not None,'retired authority')
        require(type(at) is int and type(n) is int and n>0 and at>=0,'invalid byte interval')
        require(mode in ('RE','R'),'unsupported image effect')
        if mode=='RE':require(at%WORD==n%WORD==0,'unaligned fetch')
        for pos,base,_,rights,used in self._spans:
            if rights==mode and base<=at and at+n<=base+used:
                return pos+at-base
        return None

    @contextmanager
    def borrow(self,mode,at,n):
        token=object()
        with self._lock:
            pos=self._locate(mode,at,n)
            require(pos is not None,'unbacked or unauthorized image access')
            self._order.update(struct.pack('<cQQ',mode[-1].encode(),at,n))
            self._uses[mode]+=1
            self._uses[mode+' bytes']+=n
            self._live.add(token)
        try:
            with memoryview(self._data)[pos:pos+n] as view:
                yield Borrow(view)
        finally:
            with self._lock:self._live.remove(token)

    def read(self,at,n):
        # A symbolic read outside immutable backing stays unresolved.
        if self._locate('R',at,n) is None:return None
        with self.borrow('R',at,n) as view:return tuple(view)

    def settle(self):
        with self._lock:
            require(self._data is not None and not self._live,'invalid or outstanding physical lease')
            self._data=None
            return dict(owner=self.owner,uses=dict(self._uses),order=self._order.hexdigest())


def backing(path,binary):
    data=path.read_bytes()
    image=sha256(data).hexdigest()
    require(image==binary['image'],'foreign reply image')
    mappings=[]
    segments=[]
    for line in output('readelf','-lW',path).splitlines():
        fields=line.split()
        if fields[:1]!=['LOAD']:continue
        offset,va,pa,n,size=map(lambda x:int(x,16),fields[1:6])
        mode=''.join(fields[6:-1])
        require(va==pa and offset+n<=len(data),'reply mapping')
        digest=sha256(memoryview(data)[offset:offset+n]).hexdigest()
        mappings.append([va,size,mode,n,digest])
        segments.append((offset,va,size,mode,n))
    layout=binary['realization']
    require(mappings==binary['mappings']==[s[:5] for s in layout['segments']],
            'different reply mappings')
    stop,stack=layout['limit'],layout['stack']
    require(stack>0 and all(base+size<=stop for base,size,*_ in mappings) and
            sum(mode=='RW' and base+used<=stop-stack and base+size==stop
                for base,size,mode,used,_ in mappings)==1,'unowned stack reserve')
    # Scope includes processor, physical layout, entrants and controller ABI.
    owner=address([image,binary['machine'],mappings,binary['launches'],binary['control'],
                   stop,stack,binary['finite']['abi']])
    return Image(owner,data,segments)


def decode_region(snapshot,start,words,digest,disassemble):
    with snapshot.borrow('RE',start,len(words)*WORD) as view:
        require(view.digest()==digest and view.check_words(words),
                'substituted instruction stream')
        return list(disassemble(view,start))
