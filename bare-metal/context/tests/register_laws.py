"""Translation validation of A64 register-only transfers.

A rule ends at its own transfer. It cannot authorize entry, execution of
the destination, or settlement by its caller. Source operands come from
LLVM. The second interpretation uses the pinned SLEIGH byte coordinates.
"""
from collections import Counter
from hashlib import sha256
import json
import re
import struct

from control import WORD, transfer
from effects import catalog, factor
from families import address, require
from instructions import decode
from proof_kernel import check_kernel
from transfer_law import Machine, location, put


def candidate(region):
    ops=region['operations']
    return (ops.keys() <= {'mov','add','sub','adrp','b','ret'} and
            ops.get('b',0)+ops.get('ret',0)==1)


def domain(asm,start,transfers,layout,machine):
    """Select by actual operands. Other encodings keep their original claims."""
    ports,_=layout
    stop=start+len(asm)*WORD
    if any(dest is not None and start<dest<stop for _,dest in transfers.values()):
        return False
    edge=transfers.get(stop-WORD)
    if not edge or not (asm[-1]=='ret' or edge[0]=='b' and edge[1]!=start):
        return False
    for text in asm[:-1]:
        op,_,fields=text.partition('\t')
        name,*args=fields.split(', ')
        if name.startswith('w'):
            if op!='mov' or len(args)!=1 or not args[0].startswith('#'):
                return False
            if not 0<=int(args[0][1:],0)<1<<(machine.width*4):
                return False
            name='x'+name[1:]
        if name not in ports or ports[name] in (machine.sp,machine.link):
            return False
        if op=='adrp' and len(args)==1 and args[0].startswith('#'):
            continue
        if len(args)!={'mov':1,'add':2,'sub':2}.get(op):
            return False
        for token in args:
            if token not in ports and token!='xzr' and not (
                    token.startswith('#') and 0<=int(token[1:],0)<machine.modulus):
                return False
    return True


def capture(machine,region,code,transfers,operands,terms):
    start=region['start']
    ports={tuple(v):i for i,v in enumerate(machine.profile['ports'])}
    keys=[]
    def observe(pc,word,row,kind):
        shape,_=factor(row,kind,ports)
        keys.append(terms[shape])
    machine.lift(code,start,transfers,operands,observe)
    return [start,code.hex(),keys]


def registers(machine):
    # Derive physical slices from the admitted processor language. W writes
    # become full X definitions. SP and the link port are independent inputs.
    ports={name:location(v) for name,v in machine.decoder.registers.items()
           if re.fullmatch('x[0-9]+',name)}
    ports['sp']=machine.sp
    require(machine.link in ports.values() and machine.pc not in ports.values(),
            'foreign register topology')
    scratch={location(machine.decoder.registers['tmp'+flag]) for flag in ('CY','OV','NG','ZR')}
    spans=set()
    for space,at,size in [*ports.values(),machine.pc,*scratch]:
        span=set(range(at,at+size))
        require(space=='register' and not spans&span,'overlapping architectural ports')
        spans.update(span)
    return ports,scratch


def equation(machine,layout,pc,text,row):
    """Produce both sides of one functional update on an arbitrary pre-state."""
    ports,scratch=layout
    bits=machine.width*8
    variables={}
    constants={}
    def var(key):
        return 'a'+str(variables.setdefault(key,len(variables)))
    def literal(value):
        require(0<=value<machine.modulus,'out-of-range immediate')
        return 'v'+str(constants.setdefault(value,len(constants)))
    def source(token):
        if token=='xzr':
            return literal(0)
        if token.startswith('#'):
            return literal(int(token[1:],0))
        return var(ports[token])
    op,_,fields=text.partition('\t')
    args=fields.split(', ')
    if op=='ret':
        require(not fields,'non-link return')
        dest=machine.pc
        expected=var(machine.link)
    elif op=='b':
        dest=machine.pc
        expected=literal(pc+int(fields.removeprefix('#'),0))
    else:
        name,*operands=args
        if name.startswith('w'):
            # A MOV immediate in Wd clears the high half, even when an
            # earlier definition of Xd was live.
            require(op=='mov' and operands[0].startswith('#') and
                    0<=int(operands[0][1:],0)<1<<(bits//2),'unexpected word operation')
            name='x'+name[1:]
        dest=ports[name]
        require(dest not in (machine.sp,machine.link),'changed frame port')
        if op=='mov':
            arg,=operands
            expected=source(arg)
        elif op=='adrp':
            # ADRP clears the low 12 bits of the PC by ISA definition.
            offset,=operands
            delta=int(offset.removeprefix('#'),0)
            require(delta%(1<<12)==0,'unaligned page operand')
            expected=literal(((pc>>12<<12)+delta)%machine.modulus)
        else:
            require(op in ('add','sub'),'outside register algebra')
            left,right=map(source,operands)
            expected='('+left+(' + ' if op=='add' else ' - ')+right+')'

    temps={}
    outputs=[]
    def read(key):
        space,at,width=key
        require(width==machine.width,'incompatible machine width')
        if space=='const':
            return literal(at)
        if space=='unique':
            return temps[key]
        require(key in ports.values(),'unbound physical register')
        return var(key)
    for j,(kind,out,inputs) in enumerate(row):
        if kind in ('BRANCH','RETURN'):
            require(j==len(row)-1 and out is None and len(inputs)==1,'nonterminal transfer')
            target,=inputs
            if kind=='BRANCH':
                require(op=='b' and target[0]=='ram' and target[2]==machine.width,
                        'indirect branch in register law')
                outputs.append((machine.pc,literal(target[1])))
            else:
                require(op=='ret' and target==machine.pc,'unbound return register')
            continue
        require(out is not None,'external effect in register law')
        values=list(map(read,inputs))
        if out in scratch:
            # Flag intermediates are private to SLEIGH and never readable
            # as inputs here. Architectural flag destinations are forbidden.
            require(kind in ('INT_CARRY','INT_SCARRY','INT_SLESS','INT_EQUAL','INT_SBORROW')
                    and len(values)==2,'unverified status effect')
            continue
        require(out[2]==machine.width,'partial definition')
        if kind=='COPY':
            value,=values
        else:
            require(kind in ('INT_ADD','INT_SUB'),'unverified register operation')
            left,right=values
            value='('+left+(' + ' if kind=='INT_ADD' else ' - ')+right+')'
        if out[0]=='unique':
            put(temps,out,value,machine.modulus)
        else:
            outputs.append((out,value))
    require(len(outputs)==1 and outputs[0][0]==dest,'wrong register effect')
    # The same law can be used at any physical binding. Equal constants or
    # register inputs share variables only after checking exact coordinates.
    law=[bits,len(variables),len(constants),expected,outputs[0][1]]
    return law,[dest,list(variables),list(constants)]


def compose(machine,start,asm,steps,laws,frame):
    """Instantiate both programs over arbitrary initial architectural ports.
    Re-derive PC-relative values and W zero extension in the kernel. The
    successor includes the entire register file, not just modified slices.
    """
    bits=machine.width*8
    def imm(n):
        require(type(n) is int,'noninteger coordinate')
        return f'({n}#{bits})' if n>=0 else f'(-{-n}#{bits})'
    def port(p):
        require(p[0]=='register' and p[2]==machine.width and type(p[1]) is int and
                p[1]>=0,'foreign state port')
        return p[1]
    outputs=[]
    states=['s','s']
    for i,(line,(label,(dest,inputs,literals))) in enumerate(zip(asm,steps,strict=True)):
        width,n,m,left,right=laws[label]
        require((width,n,m)==(bits,len(inputs),len(literals)),'unbound equation')
        op,_,fields=line.partition('\t')
        pc=start+i*WORD
        def instantiate(term,state):
            def read(match):
                kind,j=match.groups()
                j=int(j)
                return f'({state} {port(inputs[j])})' if kind=='a' else imm(literals[j])
            return re.sub(r'\b([av])([0-9]+)\b',read,term)
        values=[instantiate(expr,state) for expr,state in zip((left,right),states)]
        if op in ('b','adrp'):
            offset=int(fields.split('#')[-1],0)
            base=imm(pc)
            if op=='adrp':
                base=f'(BitVec.ofNat {bits} (({pc} / 2^12) * 2^12))'
            values[0]=f'({base} + {imm(offset)})'
        elif op=='mov' and fields.startswith('w'):
            value=int(fields.split('#')[-1],0)
            values[0]=f'(BitVec.zeroExtend {bits} {value}#{bits//2})'
        for side,value in enumerate(values):
            new=f's{i}_{side}'
            outputs.append(f'  let {new} := put {states[side]} {port(dest)} {value}')
            states[side]=new
    index=len(steps)-1
    # Reconcile every claimed outgoing affine relationship independently
    # of Machine.solve. The destination's future behavior is out of scope.
    claims=[f'{states[0]} = {states[1]}']
    if asm[-1]=='ret':
        require(not frame['outgoing'] and frame['returns']==[[index,True,True,[]]],
                'unproved return frame')
        claims.append(f'{states[1]} {port(machine.pc)} = s {port(machine.link)}')
    else:
        (i,op,target,bindings),=frame['outgoing']
        require(not frame['returns'] and i==index and op=='b','different terminal edge')
        claims.append(f'{states[1]} {port(machine.pc)} = {imm(target)}')
        for reg,origin,offset in bindings:
            value=f's {port(origin)}'
            if int(offset):
                value=f'({value} + {imm(int(offset))})'
            claims.append(f'{states[1]} {port(reg)} = {value}')
    claims.extend(f'{states[1]} {port(p)} = s {port(p)}' for p in (machine.link,machine.sp))
    return '\n'.join(outputs+['  '+' ∧ '.join(claims)])+' := by repeat first | constructor | rfl'
def kernel(laws,bits,compositions):
    source=['import Std']
    expected=[]
    for key,law in sorted(laws.items()):
        bits,n,m,left,right=law
        used=set(re.findall(r'[av][0-9]+',left+' '+right))
        args=[f'a{i}' for i in range(n)]+[f'v{i}' for i in range(m)]
        args=[arg for arg in args if arg in used]
        name='update_'+key
        source.append(f'theorem {name} ({" ".join(args)} : BitVec {bits}) : {left} = {right} := rfl')
        source.append('#print axioms '+name)
        expected.append("'"+name+"' does not depend on any axioms")
    source.append(f'abbrev State := Nat → BitVec {bits}')
    source.append(f'def put (s : State) (d : Nat) (v : BitVec {bits}) : State := fun r => if r = d then v else s r')
    for key,body in sorted(compositions.items()):
        name='transfer_'+key
        source.append(f'theorem {name} (s : State) :\n'+body)
        source.append('#print axioms '+name)
        expected.append("'"+name+"' does not depend on any axioms")
    text='\n'.join(source)+'\n'
    return [check_kernel(text,expected),address(text)]


def validate(binary,transfers,sinks):
    """Re-lift the complete selected intervals. Bind every dictionary occurrence."""
    machine=Machine()
    require(machine.profile==binary['machine'],'foreign register machine')
    layout=registers(machine)
    ports={tuple(v):i for i,v in enumerate(machine.profile['ports'])}
    regions=[r for r in binary['regions'] if candidate(r)]
    terms={}
    laws={}
    applications={}
    compositions={}
    with decode() as disassemble:
        for region,(start,encoded,keys) in zip(regions,binary['registers'],strict=True):
            body=bytes.fromhex(encoded)
            require(start==region['start'] and len(keys)==region['words'] and
                    len(body)==len(keys)*WORD and sha256(body).hexdigest()==region['code'],
                    'foreign register body')
            stop=start+len(body)
            asm=list(disassemble(body,start))
            require(Counter(line.split()[0] for line in asm)==region['operations'],'invalid transfer interval')
            operands={}
            for i,((word,),line) in enumerate(zip(struct.iter_unpack('<I',body),asm,strict=True)):
                pc=start+i*WORD
                edge=transfer(pc,word,line)
                require(edge==transfers.get(pc),'changed register control')
                if edge and edge[0]=='ret':
                    operands[pc]=line
            if not domain(asm,start,transfers,layout,machine):
                continue
            uses=Counter()
            demand=Counter()
            signature=sha256()
            steps=[]
            def observe(pc,word,row,kind):
                i=len(steps)
                require(pc==start+i*WORD,'changed instruction order')
                law,binding=equation(machine,layout,pc,asm[i],row)
                label=address(law)
                require(laws.setdefault(label,law)==law,'ambiguous register rule')
                steps.append([label,binding])
                shape,values=factor(row,kind,ports)
                key=keys[i]
                require(type(key) is int and 0<=key<binary['transformations']['terms']
                        and terms.setdefault(key,shape)==shape,'changed machine dictionary')
                demand[key]+=1
                uses.update(words=1,steps=len(row))
                item=[pc,word,key,[str(v[1]) for v in values]]
                signature.update(json.dumps(item,separators=(',',':')).encode()+b'\n')
            frame=machine.solve(body,start,transfers,operands,sinks,observe)
            require(frame==region['continuity'] and frame['visited']==len(keys) and
                    not any(frame[k] for k in ('calls','footprint','addresses','admitted','conditions')) and
                    not any(region[k] for k in ('system','registerTransfers','accesses','retirements')) and
                    not any(region['demand'].values()),'unproved frame effect')
            require(uses==region['effects']['uses'] and
                    signature.hexdigest()==region['effects']['bindings'],'different ordered effects')
            require(start not in applications,'duplicate register region')
            theorem=compose(machine,start,asm,steps,laws,frame)
            require(compositions.setdefault(address(theorem),theorem)==theorem,'aliased transfer')
            applications[start]=(region,demand,steps)
    if not applications:
        return {}
    identities=dict(zip(sorted(terms),catalog([terms[i] for i in sorted(terms)]),strict=True))
    evidence=kernel(laws,machine.width*8,compositions)
    result={}
    for start,(region,demand,steps) in applications.items():
        definitions=address([(identities[i],demand[i]) for i in sorted(demand)])
        require(definitions==region['effects']['definitions'],'unbound register definitions')
        result[start]=[evidence,steps,region['code'],region['effects'],address(region['continuity'])]
    return result
