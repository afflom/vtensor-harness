"""Lower an addressed dictionary and its bindings. No reference ELF or receipt input."""
from base64 import b64decode
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import sys
import struct
from tempfile import TemporaryDirectory
from control import WORD, require, transfer, closed_calls
from coordinates import Coordinates
from effects import factor
from transfer_law import Machine
from retirement import project
from objects import Elf, effects, reference_library
from processor import PROFILE
from instructions import decode


def instantiate(fields, values):
    require(len(fields)==len(values)+1,'wrong assembly arity')
    op=fields[0]
    for value,part in zip(values,fields[1:],strict=True):
        require(re.fullmatch(r'0x[0-9a-fA-F]+|[0-9]+',value),'non-numeric operand')
        op+=value+part
    # Only one operation. Decoding below requires exact canonical LLVM spelling.
    require(re.fullmatch(r'[a-z][a-z0-9.]*(?:\t[a-zA-Z0-9_.,#!\[\] +\-{}]+)?',op),
            'invalid assembly operation')
    mnemonic,sep,args=op.partition('\t')
    tokens=re.split(r'(0x[0-9a-fA-F]+|[0-9]+)',args)
    tokens[0]=mnemonic+sep+tokens[0]
    require(tokens[::2]==fields and tokens[1::2]==values,'noncanonical operand binding')
    return op


def assemble(operations):
    with TemporaryDirectory() as tmp:
        base=Path(tmp)
        (base/'terms.s').write_text('.section .text.composed,"ax"\n'+'\n'.join(operations)+'\n')
        source=base/'emit.rs'
        source.write_text('#![no_std]\ncore::arch::global_asm!(include_str!("terms.s"),options(raw));\n')
        obj=base/'terms.o'
        unit=PROFILE['frameUnit']
        sdk=reference_library(PROFILE).parents[3]
        build=(Path(__file__).resolve().parents[1]/'system/build.sh').read_text()
        features,=re.findall(r'-Ctarget-feature=[+\-a-z0-9_,]+',build)
        subprocess.run(['rustc','--edition='+unit['dialect'],'--target='+unit['target'],
                        '--sysroot='+str(sdk),'--crate-type=lib','--emit=obj',
                        features,'-o',obj,source],check=True)
        elf=Elf(obj.read_bytes(),1)
        code=elf.names.index('.text.composed')
        result=elf.bytes(code)
        require(len(result)==len(operations)*WORD and not effects(elf,code),'unresolved encoding')
        return result


def frozen(value):
    return tuple(map(frozen,value)) if isinstance(value,list) else value


def slots(shape):
    coordinates={}
    for _,out,args in shape[1]:
        for ref in (out,*args):
            if ref is None or isinstance(ref,str):continue
            domain,width,index,_=ref
            require(coordinates.setdefault(index,(domain,width))==(domain,width),'changed domain')
    return [coordinates[i] for i in range(len(coordinates))]


def verify(machine,code,spans,bindings,definitions,instructions):
    ports={tuple(v):i for i,v in enumerate(machine.profile['ports'])}
    offset=0
    position=0
    def observe(pc,word,row,kind):
        nonlocal position
        start,key,values,_,_=bindings[position]
        shape,inputs=factor(row,kind,ports)
        require(start==pc and shape==definitions[key] and values==[str(v[1]) for v in inputs],
                'generated transfer differs at '+hex(pc))
        position+=1
    controls={}
    indirect={}
    barriers=set()
    sites={}
    with decode() as disassemble:
        for _,start,count in spans:
            sites[start]=[]
            segment=code[offset:offset+count*WORD]
            offset+=len(segment)
            for i,((word,),op) in enumerate(zip(struct.iter_unpack('<I',segment),
                                                 disassemble(segment,start),strict=True)):
                pc=start+i*WORD
                require(op==instructions[offset//WORD-count+i],'placed operation differs')
                if word >> 24 in (0xd4,0xd5):
                    barriers.add(pc)
                    sites[start].append([i,word,op])
                edge=transfer(pc,word,op)
                if edge:
                    controls[pc]=edge
                    if edge[0] in ('br','blr','ret'):
                        indirect[pc]=op
    # The emitted image supplies the complete control graph. A call or
    # island can target another span, so solve only after the last edge.
    sinks=closed_calls(controls,barriers)
    frames=[]
    for _,start,count in spans:
        begin=position*WORD
        continuity=machine.solve(code[begin:begin+count*WORD],start,controls,indirect,sinks,observe)
        frames.append([continuity,sites[start],project(sites[start],continuity)])
    require(position==len(bindings) and offset==len(code),'incomplete lift')
    return frames


def emit(layout, bindings, forms, laws, output, image,machine):
    definitions=[frozen(shape) for _,shape in laws]
    parameters=list(map(slots,definitions))
    coordinates=Coordinates(machine)
    derived=physical=0
    gaps,tail=layout
    instructions=[]
    seen={}
    for gap,start,count in gaps:
        require(type(count)==int and count>0,'empty executable span')
        for i in range(count):
            pc,key,values,index,residual=bindings[len(instructions)]
            require(pc==start+i*WORD and type(index)==int and index>=0 and
                    type(key)==int and key>=0,'binding outside domain')
            _,(law,fields,plan)=forms[index]
            require(law==laws[key][0] and seen.setdefault(index,len(seen))==index,
                    'unbound physical form')
            args=coordinates.resolve(pc,fields,plan,values,residual,parameters[key])
            derived+=len(args)-len(residual)
            physical+=len(residual)
            instructions.append(instantiate(fields,args))
    require(len(instructions)==len(bindings) and len(seen)==len(forms),'unused physical inputs')
    # PC-relative literals are already displacements. Every distinct concrete
    # instruction has exactly one encoding in this domain. Never share a
    # register effect or continuation on that basis.
    dictionary=dict.fromkeys(instructions)
    ordered=list(dictionary)
    packed=assemble(ordered)
    with decode() as decode_all:
        require(list(decode_all(packed,0))==ordered,'noncanonical encoding or relocation')
    for i,op in enumerate(ordered):
        dictionary[op]=packed[i*WORD:(i+1)*WORD]
    code=b''.join(map(dictionary.__getitem__,instructions))
    frames=verify(machine,code,gaps,bindings,definitions,instructions)
    print(image,'encoded',len(ordered),'of',len(instructions),'derived',derived,'physical',physical)
    product=bytearray()
    offsets=[]
    pos=0
    for gap,start,count in gaps:
        product.extend(b64decode(gap,validate=True))
        offsets.append((len(product),start,count*WORD))
        product.extend(code[pos:pos+count*WORD])
        pos+=count*WORD
    product.extend(b64decode(tail,validate=True))
    require(sha256(product).hexdigest()==image,'generated executable differs')
    elf=Elf(product,2)
    section,base,text=elf.text()
    for off,start,n in offsets:
        require(off==elf.sections[section][4]+start-base and base<=start and
                start+n<=base+len(text),'code outside admitted placement')
    with (output/(image+'.elf')).open('xb') as file:
        file.write(product)
    with (output/(image+'.frames')).open('x') as file:
        json.dump(frames,file,separators=(',',':'))
    with (output/(image+'.words')).open('xb') as file:
        file.write(code)


def lower(stream,output):
    from import_sail import verify as check_specification
    check_specification()
    machine=Machine()
    state='layout'
    for line in stream:
        name,kind,value=json.loads(line)
        require(kind==state or (state=='binding' and kind=='encodings'),'out of phase')
        if kind=='layout':
            image=name
            layout=value
            bindings=[]
            state='binding'
        else:
            require(name==image,'mixed image')
            if kind=='binding':
                bindings.append(value)
            elif kind=='encodings':
                forms=value
                state='definitions'
            else:
                emit(layout,bindings,forms,value,output,image,machine)
                state='layout'
    require(state=='layout','unsettled emission')


if __name__=='__main__':
    with Path(sys.argv[1]).open() as stream:
        lower(stream,Path(sys.argv[2]))
