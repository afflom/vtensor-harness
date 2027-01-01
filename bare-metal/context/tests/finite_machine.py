"""Translation validation for finite partial functions with scalar input ports.

The linked pass obtains the ABI and ordered operations from the pinned
SLEIGH definition. Offline replay uses that same addressed projection.
Only the loaded image is modeled here. Device quiescence, continued
immutability and correct entry by callers are separate proof obligations.
"""
from hashlib import sha256
from itertools import product
from math import prod
import json
import struct

from control import WORD, transfer
from collections import Counter
from effects import catalog, factor
from families import require, address, OPEN
from instructions import decode, output
from transfer_law import location, forget
from retirement import WORDS


def calling_convention(machine):
    import pypcode
    arch = pypcode.ArchLanguage.from_id(machine.profile['language'])
    proto, = arch.cspecs['default','default'].findall('default_proto/prototype')
    def reg(name):
        return list(location(machine.decoder.registers[name]))
    def words(role):
        return [reg(entry.find('register').attrib['name'])
                for entry in proto.findall(role+'/pentry')
                if entry.find('register') is not None and 'storage' not in entry.attrib
                and int(entry.attrib['minsize']) <= machine.width <= int(entry.attrib['maxsize'])]
    killed = [reg(x.attrib['name']) for x in proto.findall('killedbycall/register')]
    # Explicit status flags and their decoder temporaries. No other
    # pseudo-registers are authorized by the scalar word interface.
    flags = [reg(prefix+name) for name in ('NG','ZR','CY','OV') for prefix in ('','tmp')]
    return dict(inputs=words('input'), result=words('output')[0], writes=killed+flags)


def linked_function(image, data, machine, symbol):
    """Resolve the code and its immutable data independently of the compiler."""
    names = [line.split(maxsplit=3) for line in output('nm','-SC','--defined-only',image).splitlines()]
    def segment(name, mode, rights):
        (a,n,_,_), = [row for row in names if len(row)==4 and row[2] in mode and name(row[3])]
        start,size = int(a,16),int(n,16)
        require(size>0,'empty finite binding')
        offsets=[]
        for row in output('readelf','-lW',image).splitlines():
            parts=row.split()
            if parts[:1]!=['LOAD']:
                continue
            off,base,physical,used,total = [int(k,16) for k in parts[1:6]]
            if start<base+total and base<start+size:
                require(base==physical and ''.join(parts[6:-1])==rights and
                        base<=start and start+size<=base+used,'incorrect finite placement')
                offsets.append(off+start-base)
        offset,=offsets
        payload=data[offset:offset+size]
        require(len(payload)==size,'missing domain bytes')
        return start,payload
    pc,code=segment(lambda s:s==symbol,'T','RE')
    base,contents=segment(lambda s:s.endswith('::'+symbol+'::DOMAIN'),'rR','R')
    branches={}
    operands={}
    with decode() as disassemble:
        for i,((word,),op) in enumerate(zip(struct.iter_unpack('<I',code),disassemble(code,pc),strict=True)):
            at=pc+i*WORD
            edge=transfer(at,word,op)
            if edge:
                branches[at]=edge
                operands[at]=op
    rows,calls=machine.lift(code,pc,branches,operands)
    require(not calls,'impure finite operation')
    return dict(entry=pc,code=code.hex(),base=base,data=contents.hex(),
                abi=calling_convention(machine),rows=rows),branches


def extract(image, data, machine, symbol, terms):
    record,branches=linked_function(image,data,machine,symbol)
    profile={tuple(v):i for i,v in enumerate(machine.profile['ports'])}
    record['terms']=[terms[factor(row,branches.get(record['entry']+i*WORD,(None,))[0],profile)[0]]
                     for i,row in enumerate(record['rows'])]
    return json.loads(json.dumps(record))


def maximum(width):
    return (1<<(width*8))-1


def exact(value):
    return value,value


def singleton(span):
    lo,hi=span
    require(lo==hi,'unresolved physical observation')
    return lo


def evaluate(op,out,inputs,values):
    """Unsigned bit-vector intervals. Lose precision only on dead flags.

    A wrapping interval cannot be shortened to the span of its endpoints.
    Ambiguity at a branch, load, or observation refuses the proof.
    """
    hi=maximum(out[2])
    if op in ('COPY','INT_ZEXT'):
        a,=values
        require(a[1]<=hi and (op!='COPY' or inputs[0][2]==out[2]),'narrow copy')
        return a
    if op=='BOOL_NEGATE':
        (lo,end),=values
        require(end<=1,'nonboolean branch')
        return 1-end,1-lo
    (a,b),(c,d)=values
    if op=='BOOL_AND':
        require(max(b,d)<=1,'nonboolean conjunction')
        return a*c,b*d
    if op=='INT_LEFT':
        require(c==d,'variable shift')
        if c>=out[2]*8:
            return exact(0)
        low,high=a<<c,b<<c
    else:
        require(inputs[0][2]==inputs[1][2],'mixed-width instruction')
        limit=maximum(inputs[0][2])
        if op in ('INT_SBORROW','INT_SCARRY','INT_SLESS'):
            if a!=b or c!=d:
                return 0,1
            def signed(x):
                return x if x<=limit//2 else x-limit-1
            if op=='INT_SLESS':
                return exact(int(signed(a)<signed(c)))
            result=signed(a)+(signed(c) if op=='INT_SCARRY' else -signed(c))
            return exact(int(not -(limit//2+1)<=result<=limit//2))
        if op=='INT_CARRY':
            return int(a+c>limit),int(b+d>limit)
        if op=='INT_LESSEQUAL':
            return int(b<=c),int(a<=d)
        if op=='INT_LESS':
            return int(b<c),int(a<d)
        if op in ('INT_AND','INT_OR'):
            require(a==b and c==d,'unresolved bit insertion')
            return exact(a&c if op=='INT_AND' else a|c)
        if op=='INT_EQUAL':
            return int(a==b==c==d),int(a<=d and c<=b)
        if op=='INT_ADD':
            low,high=a+c,b+d
        elif op=='INT_SUB':
            low,high=a-d,b-c
        elif op=='INT_MULT':
            low,high=a*c,b*d
        else:
            raise ValueError(('unproved scalar operation',op))
    return (low&hi,high&hi) if low//(hi+1)==high//(hi+1) else (0,hi)


def execute(program,profile,args):
    """Evaluate one input box for arbitrary unrelated register contents."""
    abi=program['abi']
    stack,link,pc=map(tuple,profile['ports'])
    modulus=maximum(pc[2])+1
    allowed=set(map(tuple,abi['writes']))
    require(all(p[0]=='register' and p[2]==pc[2] for p in abi['inputs']+[abi['result']]),
            'invalid machine word binding')
    for _,pos,width in allowed:
        require(all(pos+width<=p[1] or p[1]+p[2]<=pos for p in (stack,link,pc)),
                'unpreserved control register')
    state={}
    def write(port,value):
        forget(state,port,modulus)
        state[port]=value
    def read(port):
        if port[0]=='const':
            require(0<=port[1]<=maximum(port[2]),'noncanonical immediate')
            return exact(port[1])
        require(port in state,'unbound machine input')
        return state[port]
    for port,arg in zip(abi['inputs'][:len(args)],args,strict=True):
        write(tuple(port),arg)
    entry=program['entry']
    at=entry
    visited=[]
    reads=[]
    contents=bytes.fromhex(program['data'])
    while True:
        index,extra=divmod(at-entry,WORD)
        require(not extra and 0<=index<len(program['rows']) and index not in visited,
                'nonlocal or cyclic finite control')
        visited.append(index)
        row=program['rows'][index]
        if not row:
            word,=struct.unpack_from('<I',bytes.fromhex(program['code']),index*WORD)
            leaf=WORDS.get(word)
            require(leaf and not leaf['event'] and not leaf['writes'],'unproved empty operation')
        state={k:v for k,v in state.items() if k[0]!='unique'}
        advance=at+WORD
        for micro,(op,destination,operands) in enumerate(row):
            require(all(isinstance(v,list) for v in operands),'unresolved external effect')
            inputs=tuple(map(tuple,operands))
            target=tuple(destination) if destination else None
            if op=='CBRANCH':
                dest,guard=inputs
                require(target is None and dest[0]=='ram' and micro==len(row)-1,'unproved branch')
                test=singleton(read(guard))
                require(test in (0,1),'nonboolean predicate')
                if test:
                    advance=dest[1]
                continue
            if target==pc:
                require(op=='COPY' and inputs==(link,) and micro+2==len(row)
                        and row[-1]==['RETURN',None,[list(pc)]],'unproved return edge')
                return singleton(read(tuple(abi['result']))),reads,visited
            require(target and (target[0]=='unique' or target in allowed),'forbidden physical effect')
            values=[read(key) for key in inputs]
            if op=='LOAD':
                pointer,=values
                start=singleton(pointer)
                offset=start-program['base']
                size=target[2]
                require(0<=offset and offset+size<=len(contents),'read outside admitted domain')
                reads.append((start,size))
                value=exact(int.from_bytes(contents[offset:offset+size],'little'))
            else:
                value=evaluate(op,target,inputs,values)
            require(0<=value[0]<=value[1]<=maximum(target[2]),'invalid machine value')
            write(target,value)
        at=advance


def validate(program,profile,shape,extent,expected):
    """Prove the finite graph and the entire complement of its domain."""
    require(shape and all(type(n) is int and n>0 for n in shape) and type(extent) is int and
            extent>0 and prod(shape)==len(expected),'incomplete finite graph')
    require(all(type(x) is int and -1<=x<extent for x in expected),'invalid range')
    size,rem=divmod(len(bytes.fromhex(program['data'])),len(expected))
    require(not rem and size in (1,2,4,8) and extent<=maximum(size)
            and (size==1 or extent>maximum(size//2)),'invalid carrier')
    require(program['base']>=0 and program['base']%size==0 and program['entry']%WORD==0,
            'misaligned machine binding')
    limit=maximum(profile['ports'][0][2])
    require(max([*shape,extent])<=limit and program['base']+size*len(expected)<=limit+1,
            'unrepresentable finite domain')
    visited=set()
    output=[]
    for i,point in enumerate(product(*map(range,shape))):
        result,reads,path=execute(program,profile,list(map(exact,point)))
        require(reads==[(program['base']+i*size,size)],'incorrect or redundant finite read')
        require(result==(extent if expected[i]==-1 else expected[i]),'incorrect successor')
        output.append(-1 if result==extent else result)
        visited.update(path)
    # Split only at semantic coordinates. Correlated condition flags
    # for valid coordinates remain exact. Each invalid suffix is one box.
    for point in product(*(range(n+1) for n in shape)):
        if all(i<n for i,n in zip(point,shape)):
            continue
        box=[(i,limit) if i==n else exact(i) for i,n in zip(point,shape)]
        result,reads,path=execute(program,profile,box)
        require(not reads and result==extent,'out-of-domain effect')
        visited.update(path)
    require(visited==set(range(len(program['rows']))),'unexplained machine operations')
    return output


def projection(binary, transfers, symbol):
    """Rejoin the saved operands to the full image's effect dictionary."""
    record=binary['finite']
    entry=record['entry']
    region,=[r for r in binary['regions'] if symbol in r['names']]
    code=bytes.fromhex(record['code'])
    require(region['names']==[symbol] and region['start']==entry and region['words']==len(record['rows']) and
            len(code)==WORD*region['words'] and sha256(code).hexdigest()==region['code'],
            'wrong finite implementation')
    for pc,(kind,dest) in transfers.items():
        if not entry<=pc<entry+len(code) and dest is not None:
            require(not entry<dest<entry+len(code),'interior finite entry')
    accesses=[]
    for pc,n,rights in [(entry,len(code),'RE'),(record['base'],len(bytes.fromhex(record['data'])),'R')]:
        base,=[lo for lo,_,flags,used,_ in binary['mappings'] if lo<=pc and pc+n<=lo+used and flags==rights]
        accesses.append(base)
    ports={tuple(v):i for i,v in enumerate(binary['machine']['ports'])}
    terms={}
    demand=Counter()
    signature=sha256()
    for i,((word,),row,key) in enumerate(zip(struct.iter_unpack('<I',code),record['rows'],record['terms'],strict=True)):
        pc=entry+i*WORD
        require(type(key) is int and 0<=key<binary['transformations']['terms'],'foreign machine law')
        operations=[(op,tuple(out) if out else None,tuple(map(tuple,args))) for op,out,args in row]
        shape,operands=factor(operations,transfers.get(pc,(None,))[0],ports)
        require(terms.setdefault(key,shape)==shape,'inconsistent finite law')
        demand[key]+=1
        item=[pc,word,key,[str(v[1]) for v in operands]]
        signature.update(json.dumps(item,separators=(',',':')).encode()+b'\n')
    keys=sorted(terms)
    ids=catalog([terms[k] for k in keys])
    require(address([(digest,demand[k]) for k,digest in zip(keys,ids,strict=True)])==
            region['effects']['definitions'] and signature.hexdigest()==region['effects']['bindings'],
            'changed operation or finite operand')
    sites=sorted(pc for pc,(op,dst) in transfers.items() if op in ('bl','b') and dst==entry
                 and not entry<=pc<entry+len(code))
    require(sites,'detached finite program')
    return accesses,sites


def closed_effects(record,shape,extent):
    """Reconstruct the leaf's physical effects without consulting a frame receipt.

    All coordinates must be guarded before the address fold. Each guard is
    independently exercised by the complement proof. Only integer register
    effects, the one immutable read and ABI return may survive selection.
    """
    rows=record['rows']
    words=[w for w, in struct.iter_unpack('<I',bytes.fromhex(record['code']))]
    require(len(words)==len(rows),'incomplete scalar body')
    uses=Counter(words=len(rows),steps=sum(map(len,rows)))
    footprint,returns,admitted,guards,products=[],[],[],[],[]
    for i,(word,row) in enumerate(zip(words,rows,strict=True)):
        if not row:
            law=WORDS.get(word)
            require(law and not law['event'] and not law['writes'],'unclassified empty transfer')
            admitted.append([i,word])
        for step,(op,out,inputs) in enumerate(row):
            if op=='LOAD':
                uses[op]+=1
                uses['LOAD bytes']+=out[2]
                footprint.append([i,step,op,out[2],None])
            elif op=='RETURN':
                returns.append([i,True,True,[]])
            elif op=='CBRANCH':
                guards.append((i,inputs[0][1]))
            elif op=='INT_MULT':
                products.append(i)
            else:
                require(out and out[0] in ('register','unique'),'unclassified finite effect')
    require(len(returns)==2 and len(footprint)==1 and len(guards)==len(shape),
            'different control or access demand')
    success,refusal=(row[0] for row in returns)
    read=footprint[0][0]
    require(read+1==success and refusal+1==len(rows) and
            all(pc<read and dest==record['entry']+WORD*(success+1) for pc,dest in guards),
            'incorrect guard, result or refusal path')
    # A wide constant uses exactly its nonzero halfwords. One address
    # pair (possibly relaxed by the linker) and one fused operation per
    # nontrivial radix account for the entire remaining instruction span.
    def parts(n):
        return sum(bool(n>>i & 0xffff) for i in range(0,n.bit_length(),16))
    cursor=0
    for (pc,_),length in zip(guards,shape,strict=True):
        cursor+=2+(parts(length) if length-1>0xfff else 0)
        require(pc+1==cursor,'work before a required guard')
    radices=[n for n in shape[1:] if n!=1]
    require(len(products)==len(radices) and all(cursor<=pc<read for pc in products)
            and read==cursor+2+sum(parts(n)+1 for n in radices)
            and refusal==success+1+parts(extent),'unaccounted physical computation')
    require(not admitted or (not radices and [i for i,_ in admitted]==[cursor]),
            'unaccounted empty transfer')
    return dict(admitted=admitted,calls=[],excluded=[],returns=returns,conditions=[],
                visited=len(rows),footprint=footprint,addresses=[],outgoing=[]),dict(uses)


def refinement_family(law):
    """A static judgment. Neither caller entry nor continued immutability follows."""
    if law is None:
        return lambda _:OPEN
    shape,extent,values=law
    def apply(environment):
        binding,record,effects=environment
        frame,uses=closed_effects(record,shape,extent)
        require(uses==effects['uses'],'different transfer cost')
        # projection() reconstructs definitions and ordered bindings from
        # the actual lifted operands. The finite-image premise establishes
        # the result, read address, preserved ports and return on every path.
        return [binding,sha256(bytes.fromhex(record['code'])).hexdigest(),
                effects,address(frame)]
    return apply


def domain(doc):
    """Require the exact ordered input and result alphabets, even on aliases."""
    rows=doc['steps']
    states=list(dict.fromkeys(s for s,e,v in rows))
    events=list(dict.fromkeys(e for s,e,v in rows))
    require([(s,e) for s,e,v in rows]==list(product(states,events)),'missing or permuted domain')
    values=[-1 if v is None else states.index(v) for _,_,v in rows]
    return [len(states),len(events)],len(states),values


def coverage(models, programs, decoder, execution):
    """Walk the actual admission edges. A board serves multiple images,
    and one model may supply more than one ordered observation."""
    by_id={doc['modelKappa']:name for name,doc in models.items()}
    require(len(by_id)==len(models),'ambiguous model owner')
    roots={'provider':decoder}
    for row in programs['results']:
        require(row['program'] not in roots,'repeated image binding')
        roots[row['program']]=row['model']
    owners={name:[] for name in models}
    for program,model in sorted(roots.items()):
        todo=[model,programs['platform']]
        seen=set()
        while todo:
            current=todo.pop()
            if current in seen:
                continue
            seen.add(current)
            require(current in by_id,'unbound transition authority')
            name=by_id[current]
            owners[name].append(program)
            x=execution(name)
            for field in ('provider','arithmetic'):
                if field in x:
                    todo.append(x[field])
    require(all(owners.values()),'admission without an executable')
    return owners


def relation_family(basis):
    shape,extent,values=basis
    def apply(environment):
        program,profile=environment
        return validate(program,profile,shape,extent,values)
    return apply
