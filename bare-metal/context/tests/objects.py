"""Bind a machine region to independently relinked compiler input sections."""
import os
import json
from bisect import bisect_right
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import tarfile
import re
import struct
import subprocess
from control import require, WORD

def digest(data):
    return sha256(data).hexdigest()

def scalar(blob,offset):
    return blob[offset:blob.index(0,offset)].decode()

class Elf:
    def __init__(self,data,kind):
        self.data=data
        require(data[:6]==b'\x7fELF\x02\x01' and struct.unpack_from('<HH',data,16)==(kind,183),
                'not an AArch64 ELF64 object')
        entry=struct.Struct('<IIQQQQIIQQ')
        at,=struct.unpack_from('<Q',data,40)
        size,count,names=struct.unpack_from('<HHH',data,58)
        require(size==entry.size,'wrong section width')
        self.sections=list(entry.iter_unpack(data[at:at+size*count]))
        table=self.bytes(names)
        self.names=[scalar(table,h[0]) for h in self.sections]
        self.symbols=defaultdict(set)
        syms,=[i for i,h in enumerate(self.sections) if h[1]==2]
        strings=self.bytes(self.sections[syms][6])
        self.section_symbols={}
        for key,(name,info,_,index,pos,n) in enumerate(struct.iter_unpack('<IBBHQQ',self.bytes(syms))):
            if (info & 15)==3 and index:
                self.section_symbols[key]=(index,pos)
            if (info & 15)==2 and index:
                self.symbols[index,pos,n].add(scalar(strings,name))
    def bytes(self,index):
        at,size=self.sections[index][4:6]
        require(at+size<=len(self.data),'section extent')
        return self.data[at:at+size]
    def text(self):
        index,=[i for i,n in enumerate(self.names) if n=='.text']
        return index,self.sections[index][3],self.bytes(index)

def archive_member(path,member):
    table=subprocess.check_output(['ar','t',path],text=True).splitlines()
    require(table.count(member)==1,'ambiguous object member')
    return subprocess.check_output(['ar','p',path,member])

def inputs(root,sysroot):
    # Trust the fresh compiler invocation for its own codegen units.
    # Every library input must resolve to the target's exact SDK bytes.
    args=(root/'response.txt').read_text().splitlines()
    def source(item):
        name,member=re.fullmatch(r'(.+?)(?:\(([^()]+)\))?',item).groups()
        path=root/name
        require(name in args and path.is_file() and path.resolve().is_relative_to(root.resolve()),
                'unattributed object')
        if member:
            sdk=sysroot/path.name
            require(path.suffix=='.rlib' and sdk.read_bytes()==path.read_bytes(),'unverified archive')
            return archive_member(path,member),digest(sdk.read_bytes())
        require(name.endswith('.rcgu.o'),'unknown compiler product')
        return path.read_bytes(),None
    return source

def projection(root,sysroot):
    elf=Elf((root/'measure').read_bytes(),2)
    code,begin,data=elf.text()
    end=begin+len(data)
    source=inputs(root,sysroot)
    objects={}
    placements={}
    prior=begin
    for row in (root/'ownership.map').read_text().splitlines():
        match=re.fullmatch(r'\s*([0-9a-f]+)\s+([0-9a-f]+)\s+([0-9a-f]+)\s+\d+\s+(.+):\(([^()]*)\)',row)
        if not match:continue
        pos,lma,n=map(lambda x:int(x,16),match.groups()[:3])
        if not n or not begin<=pos<end:continue
        item,section=match.groups()[3:]
        require(prior<=pos==lma and pos+n<=end,'ambiguous placement')
        if item not in objects:
            body,archive=source(item)
            objects[item]=Elf(body,1),archive
        obj,archive=objects[item]
        index,=[i for i,k in enumerate(obj.names) if k==section]
        h=obj.sections[index]
        require(h[1]==1 and h[2]&4 and h[5]==n,'input does not own mapped text')
        prior=pos+n
        placements[pos]=(prior,obj,index,archive)
    starts=sorted(placements)
    matches={}
    for (s,pc,size),aliases in sorted(elf.symbols.items()):
        if s!=code:continue
        start=starts[bisect_right(starts,pc)-1]
        stop,obj,index,archive=placements[start]
        names=obj.symbols[index,pc-start,size]
        require(start<=pc and pc+size<=stop and aliases==names,'unverified input symbol '+str(pc))
        row=[size,digest(data[pc-begin:pc+size-begin]),start]
        require(matches.setdefault(pc,row)==row,'overlapping region')
    return placements,elf,matches

def effects(obj,index):
    result={}
    for i,h in enumerate(obj.sections):
        if h[7]==index and h[1] in (4,9):
            require(h[1]==4,'implicit addend')
            for pos,info,_ in struct.iter_unpack('<QQq',obj.bytes(i)):
                require(pos not in result,'overlapping relocations')
                result[pos]=info & 0xffffffff
    return result

def operands(path,sites,record):
    # Use the independent GNU reader for LLD's retained relocation operands.
    text=subprocess.check_output(['readelf','--relocs','--wide',path],text=True,env={**os.environ,'LC_ALL':'C'})
    records={}
    for line in text.splitlines():
        parts=line.split()
        if len(parts)<7 or not parts[2].startswith('R_AARCH64_'):continue
        va,id_,kind,value=parts[:4]
        sign,mag=parts[-2:]
        require(sign in ('+','-'),'unknown ELF addend')
        pc=int(va,16)
        if pc not in sites:continue
        info=int(id_,16)
        base=int(value,16)
        # LLD rebases a retained STT_SECTION addend to the *output*
        # section. Its input symbol can point at any contributing member.
        # Ordinary symbols instead retain their own definition address.
        if info>>32 in record.section_symbols:
            section,pos=record.section_symbols[info>>32]
            header=record.sections[section]
            require(base==pos and header[3]<=pos<=header[3]+header[5]
                    and parts[4]==record.names[section],'foreign retained section')
            base=header[3]
        target=base+int(sign+mag,16)
        require(pc not in records,'duplicate ELF address')
        records[pc]=info&0xffffffff,kind.removeprefix('R_AARCH64_'),target
    return records

def insert(word,value,shift,bits,signed=False):
    mask=(1<<bits)-1
    limit=1<<(bits-1)
    require((-limit<=value<limit if signed else 0<=value<=mask),'relocation overflow')
    return (word&~(mask<<shift)) | ((value&mask)<<shift)

def adr(word,delta):
    # AAELF64 ADRP/ADR encode a signed immhi:immlo.
    return insert(insert(word,delta&3,29,2),delta>>2,5,19,True)

def apply(word,kind,pc,target):
    if kind=='ADR_PREL_PG_HI21':
        return adr(word,(target>>12)-(pc>>12))
    if kind=='ADD_ABS_LO12_NC':
        return insert(word,target&0xfff,10,12)
    load=re.fullmatch(r'LDST(\d+)_ABS_LO12_NC',kind)
    if load:
        scale=int(load[1])//8
        require(target%scale==0,'misaligned scaled load/store')
        return insert(word,(target&0xfff)//scale,10,12)
    if kind in ('CALL26','JUMP26','CONDBR19'):
        require((target-pc)%WORD==0,'unaligned control target')
        shift,bits=(5,19) if kind=='CONDBR19' else (0,26)
        return insert(word,(target-pc)//WORD,shift,bits,True)
    raise ValueError('unknown executable relocation '+kind)

def reproduce(root,placements,elf,sections):
    record=Elf((root/'reloc').read_bytes(),2)
    _,start,actual=elf.text()
    code,at,result=record.text()
    require(start==at and result==actual,'retained relocations changed the text')
    site_types=effects(record,code)
    sites=operands(root/'reloc',site_types,record)
    taken=set()
    for begin,(stop,obj,index,archive) in placements.items():
        image=bytearray(obj.bytes(index))
        annotations=effects(obj,index)
        def read(pos):return struct.unpack_from('<I',image,pos)[0]
        def write(pos,n):struct.pack_into('<I',image,pos,n)
        for off,id_ in sorted(annotations.items()):
            pc=begin+off
            require(site_types.get(pc)==id_==sites[pc][0] and pc not in taken,'missing object relocation')
            taken.add(pc)
            _,kind,target=sites[pc]
            if kind=='ABS64':
                struct.pack_into('<Q',image,off,target)
                continue
            word=read(off)
            relocated=apply(word,kind,pc,target)
            if kind=='ADR_PREL_PG_HI21' and struct.unpack_from('<I',actual,pc-start)[0]==0xd503201f:
                # AAELF64 paired page/add relaxation. Neither word can
                # be justified by an unrelated instruction at another VA.
                reg=word&31
                require(word==0x90000000|reg and read(off+WORD)==0x91000000|(reg<<5)|reg and
                        sites[pc+WORD][1:]==('ADD_ABS_LO12_NC',target) and off+WORD in annotations,
                        'unbound address relaxation')
                relocated=0xd503201f
            elif kind=='ADD_ABS_LO12_NC' and off>=WORD and off-WORD in annotations and \
                    sites[pc-WORD][1]=='ADR_PREL_PG_HI21' and read(off-WORD)==0xd503201f:
                relocated=adr(0x10000000|(word&31),target-pc)
            write(off,relocated)
        require(image==actual[begin-start:stop-start],'unexplained words at '+hex(begin))
        sections[begin]=bytes(image)
    require(set(site_types)==taken,'residual relocation')
    return sites


def loads(elf,profile):
    """Derive initialization footprints independently of readelf's program table."""
    contract={'.'+name:purpose for name,purpose,_ in profile['memory']['sections']}
    rows=[]
    for index,h in sorted(enumerate(elf.sections),key=lambda p:p[1][3]):
        _,kind,flags,va,offset,size=h[:6]
        if not flags&2 or not size:continue
        label=elf.names[index]
        require(label in contract and kind==(1 if contract[label]=='load' else 8),
                'undeclared load or initialization')
        rights='R'+('W' if flags&1 else '')+('E' if flags&4 else '')
        require('WE' not in rights and (kind==1 or rights=='RW'),'illegal section authority')
        rows.append([label,va,size,rights,offset if kind==1 else None])
    return rows


def bindings(elf,mappings,profile):
    from board import placement
    limit,reservation=placement(elf.data)
    rows=loads(elf,profile)
    sections=[row[:4] for row in rows]
    layout=[]
    while rows:
        name,base,n,rights,file=rows.pop(0)
        end=base+n
        # Group exactly contiguous sections with the same initial authority
        # and file translation. No padding becomes authorized by a union.
        members=[name]
        while rows:
            label,at,size,flags,offset=rows[0]
            if at!=end or flags!=rights or (offset is None)!=(file is None):break
            if file is not None and offset!=file+at-base:break
            rows.pop(0)
            end+=size
            members.append(label)
        payload=b'' if file is None else elf.data[file:file+end-base]
        layout.append([base,end-base,rights,len(payload),digest(payload),members])
    require([m[:5] for m in layout]==mappings,'program and section authority differ')
    return dict(segments=layout,extents=sections,limit=limit,stack=reservation)


def reference_library(profile):
    root=Path(__file__).resolve().parents[2]/'.local/sysroot'
    if not root.is_dir():
        root=Path(subprocess.check_output(['rustc','--print','sysroot'],text=True).strip())
    return root/'lib/rustlib'/profile['frameUnit']['target']/'lib'


def realize(archive,executable,mappings,profile,auxiliary,sections):
    """Consume only the just-built LLD archive. Never run the relinked binary."""
    from relink import link
    with TemporaryDirectory() as tmp:
        with tarfile.open(archive) as tar:
            tar.extractall(tmp,filter='data')
        root=Path(tmp)/archive.stem
        args=(root/'response.txt').read_text().splitlines()
        product=link(root,args+['--Map=ownership.map'],'measure')
        from media import TAG,MAGIC,encode,roundup
        require(executable[:len(product)]==product,'unreproduced executable')
        if auxiliary:
            require(executable==product,'foreign observation trailer')
        else:
            tag,n=TAG.unpack_from(executable,len(product))
            start=len(product)+TAG.size
            desc=executable[start:start+n]
            doc=json.loads(desc)
            require(tag==MAGIC and doc['elf']==digest(product) and encode(doc)==desc and
                    doc['page']>0 and len(executable)==roundup(start+n,doc['page']) and
                    not any(executable[start+n:]),'unbound boot descriptor')
        link(root,args+['--emit-relocs'],'reloc')
        placements,elf,regions=projection(root,reference_library(profile))
        sites=reproduce(root,placements,elf,sections)
        authority=bindings(elf,mappings,profile)
        origins=[]
        for start,(end,obj,index,sdk) in placements.items():
            # Identify the contributing section, not a builder's temporary
            # directory, archive offset or an unrelated discarded section.
            fixups=effects(obj,index)
            operands=[[p,*sites[start+p]] for p in sorted(fixups)]
            origins.append([start,end-start,digest(obj.bytes(index)),sdk,len(operands),
                            digest(json.dumps(operands,separators=(',',':')).encode('ascii'))])
        return dict(authority,data=data_effects(root,elf),sections=origins,regions=[[pc,*row] for pc,row in sorted(regions.items())],
                    linker=digest((root/'version.txt').read_bytes()))

def data_effects(root,elf):
    """Retained data relocations are operands, never callable grants."""
    record=Elf((root/'reloc').read_bytes(),2)
    entries={}
    for i,h in enumerate(record.sections):
        if h[2]&2 and not h[2]&4 and h[5]:
            j,=[j for j,name in enumerate(elf.names) if name==record.names[i]]
            raw=elf.sections[j]
            require(raw[1:4]==h[1:4] and raw[5]==h[5],'different data extent')
            if h[1]!=8:
                require(elf.bytes(j)==record.bytes(i),'different data image')
            for pc,kind in effects(record,i).items():
                require(pc not in entries and h[3]<=pc and pc+8<=h[3]+h[5] and h[1]==1,
                        'data relocation outside representation')
                entries[pc]=kind
    values=operands(root/'reloc',entries,record)
    require(entries.keys()==values.keys(),'missing data relocation')
    for pc,(number,kind,target) in values.items():
        require(number==entries[pc] and kind=='ABS64','unknown data relocation')
        h,=[s for s in elf.sections if s[2]&2 and s[3]<=pc<s[3]+s[5]]
        require(struct.unpack_from('<Q',elf.data,h[4]+pc-h[3])[0]==target,'changed data operand')
    return [[pc,v[2]] for pc,v in sorted(values.items())]
