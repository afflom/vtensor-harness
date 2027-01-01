"""Import A64 selector and operand partitions. No assembler or spelling oracle."""
from dataclasses import dataclass
from functools import cache
from hashlib import sha256
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

from control import WORD, require
from import_sail import MODEL, REVISION, clauses, source
from transfer_law import LANGUAGE

WIDTH=WORD*8
DOMAIN=(1<<WIDTH)-1
ACLE='ad4d77fff9b86297d8d865454f5a0936e873a4d2'
DATABASE='58791696c0f15fcbedc9f3145da2cf1289ad31f04840f8313664628d291f45bf'
TOKENS='c64884f59d9da0663ebe6ebcf9894cdf40972921b38ed24abcda847af21810f7'
VECTORS='2e25dfb07e382252005f684320869388529de0734bb8bde456196eb33d78b98e'


def pinned(path,digest):
    data=path.read_bytes()
    require(sha256(data).hexdigest()==digest,'changed operand source '+path.name)
    return data.decode()


def acle():
    path=MODEL.parents[1]/('acle-'+DATABASE+'.tsv')
    if not path.exists():
        url=f'https://raw.githubusercontent.com/ARM-software/acle/{ACLE}/tools/intrinsic_db/advsimd.csv'
        with TemporaryDirectory(dir=path.parent) as tmp:
            db=Path(tmp)/path.name
            subprocess.run(['curl','-fsSL',url,'-o',db],check=True)
            pinned(db,DATABASE)
            db.replace(path)
    # A single vector instruction with explicit register arguments and result.
    # Keep incidence, including repeated arguments, independent of intrinsic aliases.
    demand={}
    for line in pinned(path,DATABASE).splitlines():
        cells=line.split('\t')
        if len(cells)!=5 or 'A64' not in cells[-1]:
            continue
        _,arguments,operation,result,_=cells
        mnemonic,_,args=operation.partition(' ')
        operands=tuple(x.strip() for x in args.split(','))
        if not all(re.fullmatch(r'V\w\.\d+[BHSD]',o) for o in operands):
            continue
        reads=tuple(x.partition(' -> ')[2] for x in arguments.split(';'))
        output=result.removesuffix(' -> result')
        if set(reads+(output,))==set(operands) and output==operands[0]:
            demand.setdefault((mnemonic.lower(),operands),set()).add((reads,output))
    return demand


@dataclass(frozen=True)
class Rule:
    origin: tuple
    mask: int
    fixed: int
    fields: tuple

    def __post_init__(self):
        require(0<=self.mask<=DOMAIN and self.fixed&self.mask==self.fixed,'invalid selector')
        occupied=self.mask
        names=set()
        for name,lo,width,bits in self.fields:
            require(name not in names and lo>=0 and width>0 and lo+width<=WIDTH and
                    0<bits<1<<width and not occupied&(bits<<lo),'conflicting field')
            names.add(name)
            occupied|=bits<<lo
        require(occupied==DOMAIN,'unaccounted field')

    def project(self,word):
        require(word&self.mask==self.fixed,'wrong selector')
        return tuple((word>>lo)&bits for _,lo,_,bits in self.fields)

    def realize(self,values):
        require(len(values)==len(self.fields),'wrong field arity')
        word=self.fixed
        for value,(_,lo,_,bits) in zip(values,self.fields,strict=True):
            require(type(value) is int and value&bits==value,'operand outside field')
            word|=value<<lo
        return word


@cache
def vector_tokens():
    """Join the three-vector constructor grammar to Arm's typed argument graph."""
    import pypcode
    folder=Path(pypcode.ArchLanguage.from_id(LANGUAGE).slafile_path).parent
    tokens=pinned(folder/'AARCH64instructions.sinc',TOKENS)
    vector=pinned(folder/'AARCH64neon.sinc',VECTORS)
    slices={}
    for field,lo,hi in re.findall(r'^\s*(\w+) = \((\d+),(\d+)\)',tokens,re.M):
        span=int(lo),int(hi)+1-int(lo)
        require(slices.setdefault(field,span)==span,'ambiguous token')
    demands=acle()
    tables={}
    register=r'R\w_VPR\d+\.\d+[BHSD]'
    for mnemonic,args,guard in re.findall(
            rf'^:(\w+) ({register}, {register}, {register})\nis (.*)$',vector,re.M):
        regs=args.split(', ')
        ports=tuple('V'+reg[1]+'.'+reg.split('.')[1] for reg in regs)
        key=(mnemonic,ports)
        if key not in demands:
            continue
        clauses=guard.split(' & ')
        if not all(x in regs or x=='Zd' or re.fullmatch(r'b_\d+=(?:0b[01]+|\d+)',x)
                   for x in clauses) or not set(regs)<=set(clauses):
            continue
        mask=fixed=0
        for token in clauses:
            if '=' not in token:
                continue
            field,value=token.split('=')
            lo,width=slices[field]
            bits=((1<<width)-1)<<lo
            require(not mask&bits and int(value,0)<1<<width,'ambiguous constructor')
            mask|=bits
            fixed|=int(value,0)<<lo
        fields=[]
        for reg,port in zip(regs,ports,strict=True):
            lo,width=slices[reg.partition('.')[0]]
            fields.append((port,lo,width,(1<<width)-1))
        rule=Rule(('vector',VECTORS,TOKENS,DATABASE,key,tuple(sorted(demands[key]))),
                   mask,fixed,tuple(fields))
        require(rule not in tables,'duplicate vector binding')
        tables[rule]={port:reg.partition('.')[0] for port,reg in zip(ports,regs,strict=True)}
    return tables


def partition(pattern,body):
    mask=int(''.join('0' if c=='.' else '1' for c in pattern),2)
    fixed=int(pattern.replace('.','0'),2)
    fields=[]
    for name,w,hi,lo in re.findall(r'(\w+) : bits\((\d+)\) = \[?op_code\[(\d+)(?: \.\. (\d+))?\]',body):
        lo=int(lo or hi)
        width=int(w)
        require(int(hi)+1-lo==width,'changed Sail field')
        live=((1<<width)-1)&~(mask>>lo)
        if live:
            fields.append((name,lo,width,live))
    return mask,fixed,tuple(fields)


@cache
def catalogue():
    sail=[]
    for pattern,index,body in clauses(source(MODEL,'aarch_decode.sail')):
        mask,fixed,fields=partition(pattern,body)
        sail.append((mask,fixed,index,body,fields))
    vectors=tuple(vector_tokens())
    # The extension owns only disjoint selector domains. A matching ACLE
    # relation on a Sail domain is additional incidence, never precedence.
    extension=[]
    for v in vectors:
        if all((v.fixed^fixed)&v.mask&mask for mask,fixed,*_ in sail):
            extension.append(v)
    return sail,vectors,extension


@cache
def sail_rule(index):
    mask,fixed,clause,body,fields=catalogue()[0][index]
    target=re.fullmatch(r'(\w+_decode)\(.*\)',body.strip().splitlines()[-1].strip())
    require(target,'unclassified Sail dispatch')
    return Rule(('sail',REVISION,clause,target[1]),mask,fixed,fields)


@cache
def decoder():
    sail,vectors,extension=catalogue()
    # Compile the ordered match once. Only test bits common to every
    # remaining selector. Leaf order is the original SEE order.
    def split(indices,available):
        common=available
        for i in indices:
            common&=sail[i][0]
        if not common:
            entries=[(i,*sail[i][:2]) for i in indices]
            def first(word):
                for i,mask,fixed in entries:
                    if word&mask==fixed:
                        return sail_rule(i)
                raise ValueError('unclassified instruction '+hex(word))
            return first
        groups={}
        for i in indices:
            groups.setdefault(sail[i][1]&common,[]).append(i)
        branches={key:split(group,available^common) for key,group in groups.items()}
        def dispatch(word):
            key=word&common
            require(key in branches,'unclassified instruction')
            return branches[key](word)
        return dispatch
    lookup=split(range(len(sail)),DOMAIN)
    masks={}
    for v in vectors:
        family=masks.setdefault(v.mask,{})
        require(v.fixed not in family,'duplicate vector selector')
        family[v.fixed]=v
    return lookup,masks,set(extension)


@cache
def select(word):
    require(type(word) is int and 0<=word<=DOMAIN,'invalid instruction width')
    lookup,masks,extension=decoder()
    incidence=None
    for mask,forms in masks.items():
        v=forms.get(word&mask)
        if v:
            require(incidence is None,'ambiguous vector incidence')
            incidence=v
    return (incidence if incidence in extension else lookup(word)),incidence


@cache
def schema(rule,vector):
    # Include the complete constructor and any independent numerical ports in
    # the addressed form. The inverse admits only the canonical projection.
    return rule.origin,rule.mask,rule.fixed,rule.fields,vector.origin if vector else None


@cache
def realize(definition,values):
    origin,mask,fixed,fields,_=definition
    word=Rule(origin,mask,fixed,fields).realize(values)
    require(schema(*select(word))==definition,'unadmitted encoding relation')
    return word


@cache
def attachments():
    """Resolve SLEIGH register numbers through the declared register file."""
    import pypcode
    folder=Path(pypcode.ArchLanguage.from_id(LANGUAGE).slafile_path).parent
    text=pinned(folder/'AARCH64instructions.sinc',TOKENS)
    tables={}
    for fields,names in re.findall(r'attach variables\s*\[([^\]]+)\]\s*\[([^\]]+)\];',text):
        for field in fields.split():
            if re.fullmatch(r'R\w_VPR\d+',field):
                require(field not in tables,'ambiguous register file')
                tables[field]=names.split()
    return tables


def incidence(machine,word,row):
    """Ordered physical arguments including destructive destination reads.

    A register alias never removes an argument. Surface any byte without
    an explicit reaching input in the lift. This is not a numerical proof.
    """
    _,vector=select(word)
    if not vector:
        return None
    from transfer_law import location
    mnemonic,ports=vector.origin[-2]
    demands=vector.origin[-1]
    require(len(demands)==1,'ambiguous vector demand')
    (reads,output),=demands
    # Resolve each declared port from its own field. The register token
    # carries storage width, independently of the element arrangement.
    bindings={}
    for port,number in zip(ports,vector.project(word),strict=True):
        table=attachments()[vector_tokens()[vector][port]]
        bindings[port]=location(machine.decoder.registers[table[number]])
    def span(v):
        if not v or isinstance(v,str) or v[0]!='register':
            return set()
        return set(range(v[1],v[1]+v[2]))
    observed=set()
    written=set()
    for _,out,args in row:
        for x in args:
            observed.update(span(x)-written)
        written.update(span(out))
    require(span(bindings[output])<=written,'absent vector destination')
    return (mnemonic,[[role,bindings[role],sorted(span(bindings[role])-observed)]
                      for role in reads],[output,bindings[output]])
