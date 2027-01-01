"""Lower an addressed dictionary and its bindings. No reference ELF or receipt input."""
from base64 import b64decode
from hashlib import sha256
import json
from pathlib import Path
import sys
import struct
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'))
from control import WORD, require, transfer, closed_calls
from coordinates import Coordinates
from effects import factor, catalog
from transfer_law import Machine
from retirement import project
from objects import Elf
from instructions import decode
from encoding import incidence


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


def verify(machine,code,spans,bindings,definitions):
    ports={tuple(v):i for i,v in enumerate(machine.profile['ports'])}
    offset=0
    position=0
    dependencies=[]
    def observe(pc,word,row,kind):
        nonlocal position
        start,key,values,_,_=bindings[position]
        shape,inputs=factor(row,kind,ports)
        require(start==pc and shape==definitions[key] and values==[str(v[1]) for v in inputs],
                'generated transfer differs at '+hex(pc))
        ports_at=incidence(machine,word,row)
        if ports_at:
            dependencies.append([pc,*ports_at])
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
    return frames,dependencies


def emit(layout, bindings, forms, laws, output, image,machine):
    definitions=[frozen(shape) for _,shape in laws]
    parameters=list(map(slots,definitions))
    coordinates=Coordinates(machine)
    constructors=[frozen(form) for _,form in forms]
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
            require(index<len(forms) and key<len(laws),"unknown address")
            law,definition,plan=constructors[index]
            require(law==laws[key][0] and seen.setdefault(index,len(seen))==index,
                    'unbound physical form')
            word=coordinates.resolve(pc,definition,plan,values,residual,parameters[key])
            derived+=len(plan)-len(residual)
            physical+=len(residual)
            instructions.append(word)
    require(len(instructions)==len(bindings) and len(seen)==len(forms),'unused physical inputs')
    code=struct.pack('<'+str(len(instructions))+'I',*instructions)
    frames,dependencies=verify(machine,code,gaps,bindings,definitions)
    print(image,'encoded',len(set(instructions)),'of',len(instructions),'derived',derived,
          'physical',physical,'vector incidences',len(dependencies))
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
    with (output/(image+'.ports')).open('x') as file:
        json.dump(dependencies,file,separators=(',',':'))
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
                for table in (value,forms):
                    require(catalog([v for _,v in table])==[k for k,_ in table],
                            'changed computational address')
                emit(layout,bindings,forms,value,output,image,machine)
                state='layout'
    require(state=='layout','unsettled emission')


if __name__=='__main__':
    with Path(sys.argv[1]).open() as stream:
        lower(stream,Path(sys.argv[2]))
