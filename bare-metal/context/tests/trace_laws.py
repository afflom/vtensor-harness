"""Synthesize instruction certificates from linked LLVM and SLEIGH observations.

Every word is a separate state transition. Memory replies are arbitrary and
ordered. No address, call contract, fault freedom or termination is inferred
from equivalence of the two successful-step descriptions.
"""
from collections import Counter,defaultdict
from hashlib import sha256
import re
from control import WORD
from effects import factor,expand,catalog
from families import address,require
from trace_terms import Outside,schema,INFIX,PORTS
from transfer_law import location
from conditions import NZCV,Predicate,sources,condition,compose
from trace_terms import expression

# Recover the operand relationships from the linked LLVM syntax.
MEMORY=re.compile(r'(ld|st)(r|ur|p)(s?[bh]|sw|)\t([xw](?:\d+|zr)|[bhsdq]\d+)(?:, ([xw](?:\d+|zr)|[bhsdq]\d+))?, '
                  r'\[(sp|x\d+)(?:, (?:#(-?(?:0x[\da-f]+|\d+))|([xw](?:\d+|zr))'
                  r'(?:, (lsl|[su]xt[wx])(?: #(\d+))?)?))?\](!)?(?:, #(-?(?:0x[\da-f]+|\d+)))?')
REGISTER=re.compile(r'[xw]\d+|sp')
IMMEDIATE=re.compile(r'#-?(?:0x[\da-f]+|\d+)')

def accept(ok):
    if not ok:raise Outside


class Ports:
    def __init__(self,machine):
        self.bytes=machine.width
        self.pc=machine.pc
        self.link=machine.link
        self.named={k:location(v) for k,v in machine.decoder.registers.items()
                    if REGISTER.fullmatch(k)}
        self.full={v for v in self.named.values() if v[2]==self.bytes}
        self.full.add(machine.pc)
        self.parents={v:next(p for p in self.full if p[:2]==v[:2]) for v in self.named.values()}
        self.parents[machine.pc]=machine.pc
        # The volatile operand domain comes from the same AAPCS64 profile
        # as the register translator. The platform and link stay protected.
        self.volatile=frozenset(self.named['x'+str(i)] for i in range(PORTS))
        require(self.volatile<=self.full and self.volatile.isdisjoint(
                {machine.sp,machine.link,machine.pc}),'invalid volatile frame')
        self.flags=tuple(location(machine.decoder.registers[n]) for n in NZCV)
        # Derive the complete physical register extent and all narrow
        # aliases. Unmodelled tail bytes must never disappear on a load.
        registers=machine.decoder.registers
        self.vector={k:location(v) for k,v in registers.items() if re.fullmatch(r'[bhsdq]\d+',k)}
        self.tail={}
        self.parts=set()
        banks=set()
        for name,key in self.vector.items():
            space,base,n=key
            bank=location(registers['z'+name[1:]])
            require(bank[:2]==key[:2] and space=='register' and n<=bank[2],
                    'inconsistent vector register alias')
            banks.add(bank)
            rest=[]
            while n<bank[2]:
                count=min(n,self.bytes,bank[2]-n)
                rest.append((space,base+n,count))
                n+=count
            self.tail[key]=tuple(rest)
            self.parts.update([key,*rest])
        occupied=set()
        for _,base,n in [*banks,*self.full,*self.flags]:
            span=range(base,base+n)
            require(occupied.isdisjoint(span),'overlapping register banks')
            occupied.update(span)
        self.source=sources(self.flags)
        self.scratch={location(machine.decoder.registers['tmp'+n]) for n in NZCV}
        extra=self.scratch | set(self.flags)
        require(len(extra)==2*len(NZCV) and all(k=='register' and n==1 and
                all(not a<=at<a+w for _,a,w in self.full) for k,at,n in extra),
                'unbound or overlapping flag ports')
        require(machine.sp==self.named['sp'] and machine.link in self.full and
                len({i for _,offset,n in self.full for i in range(offset,offset+n)})==
                self.bytes*len(self.full),'overlapping transfer ports')


def literal(n,size):
    return size,f'{n%(1<<(size*8))}#{size*8}'


def resize(x,n):
    size,value=x
    if size==n:return x
    op='zeroExtend' if n>size else 'setWidth'
    return n,f'(BitVec.{op} {8*n} {value})'


WIDTH={'b':1,'h':2,'w':4,'x':8}
EXTEND=re.compile(r'([su])xt([bhwx])')
PRODUCT=re.compile(r'(?:m(add|sub)|([us])m(addl|subl|ull|ulh))')


def extend(x,n,signed):
    accept(x[0]<=n)
    if not signed or x[0]==n:return resize(x,n)
    return n,f'(BitVec.signExtend {8*n} {x[1]})'


def part(x,start,size):
    accept(start>=0 and size>0 and start+size<=x[0])
    return resize(shift('lsr',x,8*start) if start else x,size)


def modified(x,mode,k,n):
    ext=EXTEND.fullmatch(mode)
    if ext:
        x=extend(part(x,0,WIDTH[ext[2]]),n,ext[1]=='s')
        mode='lsl'
    accept(x[0]==n)
    return shift(mode,x,k)


def variable_shift(op,x,count):
    accept(op in ('lsl','lsr'))
    symbol='<<<' if op=='lsl' else '>>>'
    return x[0],f'({x[1]} {symbol} {count[1]})'


def unary(op,x):
    return x[0],f'({op}{x[1]})'


def combine(op,x,y):
    n,a=x
    m,b=y
    accept(m==n)
    return n,f'({a} {op} {b})'


def flag(op,*args):
    accept(len(args)==2 and args[0][0]==args[1][0])
    return 1,expression(op,[v for _,v in args],8)


def shift(token,x,k):
    accept(token in ('lsl','lsr') and 0<=k<8*x[0])
    return combine('<<<' if token=='lsl' else '>>>',x,literal(k,x[0]))


def select(pred,yes,no):
    accept(isinstance(pred,Predicate) and yes[0]==no[0])
    # Complementary guards describe the same join with reversed arms.
    if pred.mask>pred.inverse().mask:pred,yes,no=pred.inverse(),no,yes
    return yes[0],f'(if {pred} ≠ 0 then {yes[1]} else {no[1]})'


class Step:
    def __init__(self,ports,pc,inputs):
        self.ports=ports
        self.size=ports.bytes
        self.inputs=inputs
        self.written=set()
        self.state={}
        self.events=[]
        self.exit=('next',literal(pc+WORD,self.size))

    def flags(self,mask):
        slot=self.inputs.setdefault(('NZCV',self.ports.flags),len(self.inputs))
        return Predicate(mask,slot)

    def input(self,key,n):
        # Keep one ordered memory event, with independent machine-word
        # variables for the entire reply in little-endian byte order.
        value=None
        for start in range(0,n,self.size):
            slot=key if n<=self.size else (key,start)
            index=self.inputs.setdefault(slot,len(self.inputs))
            _,word=resize((self.size,'a'+str(index)),min(n-start,self.size))
            value=word if value is None else f'({word} ++ {value})'
        return n,value

    def words(self,x):
        for start in range(0,x[0],self.size):
            yield resize(part(x,start,min(self.size,x[0]-start)),self.size)

    def separate(self,key):
        _,base,n=key
        accept(all(k not in self.ports.parts or base+n<=k[1] or k[1]+k[2]<=base
                   for k in self.state))

    def value(self,key):
        space,offset,n=key
        if space=='const':return literal(offset,n)
        if key in self.state:return self.state[key]
        if key in self.ports.source:return 1,self.flags(self.ports.source[key])
        if space=='unique':
            parents=[v for (s,o,size),v in self.state.items() if s==space and o==offset and size>n]
            accept(len(parents)==1)
            return resize(parents[0],n)
        if key in self.ports.tail:
            self.separate(key)
            self.state[key]=self.input(key,n)
            return self.state[key]
        accept(key in self.ports.parents)
        parent=self.ports.parents[key]
        if parent not in self.state:
            accept(parent!=self.ports.pc)
            pos=self.inputs.setdefault(parent,len(self.inputs))
            self.state[parent]=(self.size,'a'+str(pos))
        return resize(self.state[parent],n)

    def define(self,key,value):
        accept(key[2]==value[0] and (key[0]=='unique' or key in self.ports.full or
               key in self.ports.scratch or key in self.ports.source or key in self.ports.parts))
        if key in self.ports.parts:self.separate(key)
        if key[0]=='unique':
            _,start,size=key
            for old in list(self.state):
                s,at,n=old
                if s=='unique' and start<at+n and at<start+size:del self.state[old]
        self.state[key]=value
        if key[0]=='register' and key!=self.ports.pc and key not in self.ports.scratch:self.written.add(key)

    def load(self,at,n):
        accept(at[0]==self.size and n>0)
        slot=('reply',len(self.events),n)
        self.events.append(('read',n,at))
        return self.input(slot,n)

    def store(self,at,value):
        accept(at[0]==self.size and value[0]>0)
        self.events.append(('write',value[0],at,*self.words(value)))

    def observe(self):
        shape=[e[:2] for e in self.events]
        terms=[v for e in self.events for v in e[2:]]
        for key in sorted(self.written):
            shape.append(('define',key))
            terms.extend(self.words(self.state[key]))
        shape.append((self.exit[0],))
        terms.extend(self.exit[1:])
        accept(all(n==self.size for n,_ in terms))
        return shape,tuple(t for n,t in terms)


def expected(ports,pc,line,inputs):
    s=Step(ports,pc,inputs)
    def reg(name):
        accept(name in ports.named)
        return ports.named[name]
    def read(name):
        if name in ('xzr','wzr'):return literal(0,ports.named[name[0]+'0'][2])
        return s.value(reg(name))
    def write(name,x):
        key=reg(name)
        accept(key[2]==x[0])
        s.define(ports.parents[key],resize(x,s.size))
    def number(token):
        accept(IMMEDIATE.fullmatch(token))
        return int(token[1:],0)
    def relative(token):
        return literal(pc+number(token),s.size)
    def vector_load(name,at):
        key=ports.vector[name]
        s.define(key,s.load(at,key[2]))
        for tail in ports.tail[key]:s.define(tail,literal(0,tail[2]))
    m=MEMORY.fullmatch(line)
    if m:
        mode,form,suffix,first,second,base,delta,index,modifier,amount,pre,post=m.groups()
        accept(not index or (form=='r' and not pre and not post and
               (index.startswith('w')==(modifier in ('sxtw','uxtw')))))
        if pre or post:
            # A W register and its corresponding X register alias.
            for data in (first,second):
                if data and data not in ports.vector and not data.endswith('zr'):
                    accept(ports.parents[reg(data)]!=reg(base))
            accept(form!='ur' and
                   ((pre and delta is not None and post is None) or
                    (not pre and delta is None and post is not None)))
        accept((form=='p')==bool(second) and (not second or
            (not suffix and first[0]==second[0] and (mode=='st' or first!=second))))
        vector=first in ports.vector
        accept(not vector or (not suffix and (not second or second in ports.vector)))
        n=ports.vector[first][2] if vector else reg(first[0]+'0')[2]
        signed=suffix.startswith('s')
        # The pinned decoder sign-extends some signed W loads directly to
        # X. A W write must clear the high half. Keep this conflict open.
        if signed:accept(mode=='ld' and first.startswith('x'))
        else:accept(not suffix or first.startswith('w'))
        size=WIDTH[suffix[-1]] if suffix else n
        original=at=read(base)
        if index:
            offset=modified(read(index),modifier or 'lsl',int(amount or 0),s.size)
            at=combine('+',at,offset)
        if delta is not None:at=combine('+',at,literal(int(delta,0),s.size))
        for lane,name in enumerate([first,second] if second else [first]):
            if lane:
                at=combine('+',at,literal(size,s.size))
            if vector:
                if mode=='ld':vector_load(name,at)
                else:s.store(at,s.value(ports.vector[name]))
            elif mode=='ld':s.define(ports.parents[reg(name)],extend(s.load(at,size),s.size,signed))
            else:s.store(at,resize(read(name),size))
        if pre:write(base,combine('+',original,literal(int(delta,0),s.size)))
        if post:write(base,combine('+',original,literal(int(post,0),s.size)))
        return s.observe()
    op,_,rest=line.partition('\t')
    args=rest.split(', ')
    if op=='nop' and not rest:pass
    elif op=='ret':
        s.exit=('return',read(rest) if rest else s.value(ports.link))
    elif op in ('br','blr','b','bl'):
        target=read(rest) if op in ('br','blr') else relative(rest)
        if op in ('bl','blr'):
            s.define(ports.link,combine('+',literal(pc,s.size),literal(WORD,s.size)))
            s.exit=('call',target)
        else:s.exit=('jump',target)
    elif op.startswith('b.') or op in ('cbz','cbnz','tbz','tbnz'):
        if op.startswith('b.'):
            accept(len(args)==1)
            guard=1,s.flags(condition(op[2:]))
        elif op in ('cbz','cbnz'):
            accept(len(args)==2)
            x=read(args[0])
            guard=flag('INT_EQUAL' if op=='cbz' else 'INT_NOTEQUAL',x,literal(0,x[0]))
        else:
            accept(len(args)==3)
            x=read(args[0])
            bit=combine('&&&',shift('lsr',x,number(args[1])),literal(1,x[0]))
            clear=flag('INT_EQUAL',bit,literal(0,x[0]))
            guard=flag('INT_EQUAL',clear,literal(int(op=='tbz'),1))
        s.exit=('branch',resize(guard,s.size),relative(args[-1]),s.exit[1])
    elif op in ('csel','cset','cinc','csinc'):
        guard=s.flags(condition(args[-1]))
        dst=args[0]
        if op=='cset':
            accept(len(args)==2)
            s.define(ports.parents[reg(dst)],resize((1,guard),s.size))
        else:
            accept(len(args)==(3 if op=='cinc' else 4))
            a=read(args[1])
            b=a if op=='cinc' else read(args[2])
            if op!='csel':b=combine('+',b,literal(1,b[0]))
            write(dst,select(guard.inverse() if op=='cinc' else guard,a,b))
    elif op in ('ldr','ldrsw') and len(args)==2:
        dst,offset=args
        if dst in ports.vector:
            accept(op=='ldr')
            vector_load(dst,relative(offset))
            return s.observe()
        n=reg(dst)[2]
        size=WIDTH['w'] if op=='ldrsw' else n
        write(dst,extend(s.load(relative(offset),size),n,op=='ldrsw'))
    elif op in ('lsl','lsr') and len(args)==3:
        dst,src,amount=args
        x=read(src)
        if amount.startswith('#'):v=shift(op,x,number(amount))
        else:
            mask=literal(x[0]*8-1,x[0])
            count=combine('&&&',read(amount),mask)
            v=variable_shift(op,x,resize(count,s.size))
        write(dst,v)
    elif (ext:=EXTEND.fullmatch(op)) and len(args)==2:
        dst,src=args
        x=part(read(src),0,WIDTH[ext[2]])
        s.define(ports.parents[reg(dst)],extend(x,s.size,False) if ext[1]=='u'
                 else resize(extend(x,reg(dst)[2],True),s.size))
    elif (product:=PRODUCT.fullmatch(op)):
        narrow,sign,wide=product.groups()
        mode=narrow or wide
        accumulate=mode.startswith(('add','sub'))
        accept(len(args)==(4 if accumulate else 3))
        dst,lhs,rhs,*acc=args
        n=reg(dst)[2]
        width=n*2 if mode=='ulh' else n
        x,y=read(lhs),read(rhs)
        accept(x[0]==y[0] and width==x[0]*(2 if sign else 1))
        value=combine('*',extend(x,width,sign=='s'),extend(y,width,sign=='s'))
        if accumulate:value=combine('+' if mode.startswith('add') else '-',read(acc[0]),value)
        if mode=='ulh':value=part(value,n,n)
        write(dst,value)
    elif op in ('neg','mvn') and len(args)==2:
        write(args[0],unary('-' if op=='neg' else '~~~',read(args[1])))
    elif op=='movk' and len(args) in (2,3):
        dst,imm,*modifier=args
        n=reg(dst)[2]
        bits=8*WIDTH['h']
        k=0
        if modifier:
            mode,_,amount=modifier[0].partition(' ')
            accept(mode=='lsl')
            k=number(amount)
        value=number(imm)
        accept(0<=k<8*n and k%bits==0 and 0<=value<1<<bits)
        kept=combine('&&&',read(dst),literal(~(((1<<bits)-1)<<k),n))
        write(dst,combine('|||',kept,literal(value<<k,n)))
    elif op=='mov' and len(args)==2:
        dst,src=args
        n=reg(dst)[2]
        if src.startswith('#'):
            s.define(ports.parents[reg(dst)],literal(number(src)%(1<<(8*n)),s.size))
        else:write(dst,read(src))
    elif op in ('adr','adrp') and len(args)==2:
        # A64 ADRP adds a page displacement to PC<63:12>:Zeros(12).
        origin=pc if op=='adr' else (pc>>12)<<12
        write(args[0],literal(origin+number(args[1]),s.size))
    elif op in INFIX or op in STATUS:
        operation=STATUS.get(op,op)
        discard=op in ('cmp','cmn','tst')
        operands=args if discard else args[1:]
        accept(len(operands) in (2,3))
        src,other,*modifier=operands
        x=read(src)
        y=literal(number(other),x[0]) if other.startswith('#') else read(other)
        if modifier:
            mode,_,k=modifier[0].partition(' ')
            y=modified(y,mode,number(k) if k else 0,x[0])
        result=combine(INFIX[operation],x,y)
        if op in STATUS:
            zero=literal(0,x[0])
            carry,overflow=literal(0,1),literal(0,1)
            if operation=='add':
                carry,overflow=flag('INT_CARRY',x,y),flag('INT_SCARRY',x,y)
            if operation=='sub':
                carry,overflow=flag('INT_LESSEQUAL',y,x),flag('INT_SBORROW',x,y)
            updates=(flag('INT_SLESS',result,zero),flag('INT_EQUAL',result,zero),carry,overflow)
            for key,value in zip(ports.flags,updates,strict=True):s.define(key,value)
        if not discard:write(args[0],result)
    else:raise Outside
    return s.observe()


STATUS={op:base for base,alias in [('add','cmn'),('sub','cmp'),('and','tst')] for op in (base+'s',alias)}
BINARY={'INT_ADD':'+','INT_SUB':'-','INT_AND':'&&&','INT_OR':'|||','INT_XOR':'^^^','INT_MULT':'*'}
INDIRECT={'BRANCHIND':'jump','CALLIND':'call','RETURN':'return'}

COMPARISON={'INT_EQUAL','INT_NOTEQUAL','INT_LESS','INT_LESSEQUAL','INT_SLESS',
            'INT_SBORROW','INT_SCARRY','INT_CARRY'}


def lifted(ports,pc,row,inputs):
    s=Step(ports,pc,inputs)
    pending=None
    for i,(op,out,args) in enumerate(row):
        if op=='CBRANCH' and args[0][0]=='const':
            # A local p-code fork may select a value. It cannot skip an
            # external effect. Preserve both arms and eliminate dead temporaries.
            accept(pending is None and out is None and len(args)==2)
            at=i+args[0][1]
            guard=s.value(args[1])[1]
            accept(i<at<len(row) and isinstance(guard,Predicate))
            pending=at,guard,s.state.copy()
            continue
        if pending:
            at,guard,before=pending
            if i==at:
                require(all(k in s.state for k in before if k[0]=='register'),'lost register at join')
                # Both arms read the same incoming registers. Registers
                # first read in the skipped span are still pure inputs.
                s.state={k:v if v==s.state[k] else select(guard,v,s.state[k])
                         for k,v in before.items() if k in s.state}
                pending=None
            else:
                accept(out is not None and out[0]=='unique' and op not in ('LOAD','STORE','CALLOTHER'))
        if op=='STORE':
            accept(out is None and len(args)==2)
            s.store(*map(s.value,args))
            continue
        if op in INDIRECT or op in ('BRANCH','CBRANCH','CALL'):
            accept(i==len(row)-1 and out is None)
            if op in INDIRECT:
                accept(args==(ports.pc,))
                s.exit=(INDIRECT[op],s.value(ports.pc))
            else:
                accept(args[0][0]=='ram' and len(args)==(2 if op=='CBRANCH' else 1))
                target=literal(args[0][1],s.size)
                if op!='CBRANCH':s.exit=('call' if op=='CALL' else 'jump',target)
                else:
                    guard=s.value(args[1])
                    accept(guard[0]==1)
                    s.exit=('branch',resize(guard,s.size),target,s.exit[1])
            continue
        accept(out is not None and (op in BINARY or op in COMPARISON or op.startswith('BOOL_')
               or op in ('COPY','LOAD','INT_ZEXT','INT_SEXT','SUBPIECE','INT_2COMP','INT_NEGATE',
                         'INT_RIGHT','INT_LEFT')))
        accept(out!=ports.pc or (op=='COPY' and row[-1][0] in INDIRECT and
               i+(3 if row[-1][0]=='CALLIND' else 2)==len(row)))
        values=list(map(s.value,args))
        if op in BINARY:
            accept(len(values)==2)
            v=combine(BINARY[op],*values)
        elif op=='SUBPIECE':
            accept(len(values)==2 and args[1][0]=='const')
            v=part(values[0],args[1][1],out[2])
        elif op in ('INT_RIGHT','INT_LEFT'):
            accept(len(values)==2)
            mode='lsl' if op=='INT_LEFT' else 'lsr'
            v=shift(mode,values[0],args[1][1]) if args[1][0]=='const' else variable_shift(mode,*values)
        elif op.startswith('BOOL_') or op in COMPARISON:
            if any(isinstance(t,Predicate) for _,t in values):
                v=1,compose(op,[t for _,t in values])
            else:
                accept(op in COMPARISON)
                v=flag(op,*values)
        else:
            accept(len(values)==1)
            v=values[0]
            if op=='LOAD':v=s.load(v,out[2])
            elif op in ('INT_ZEXT','INT_SEXT'):
                accept(v[0]<out[2])
                v=extend(v,out[2],op=='INT_SEXT')
            elif op in ('INT_2COMP','INT_NEGATE'):
                v=unary('-' if op=='INT_2COMP' else '~~~',v)
        s.define(out,v)
    return s.observe()


def derive(ports,pc,line,row):
    inputs={}
    try:
        shape,left=expected(ports,pc,line,inputs)
        actual,right=lifted(ports,pc,row,inputs)
    except Outside:
        return None
    require(shape==actual,('event disagreement',pc,line,shape,actual))
    # LLVM can print ORR from the zero register as a literal MOV. Lift
    # that literal at its actual source width, then let Lean check both
    # sides of the universal equation, including the architectural zero.
    if left!=right and line.startswith('mov\tw') and '#' in line:
        dst,src=line.split('\t')[1].split(', ')
        require(IMMEDIATE.fullmatch(src),'unexpected register move')
        n=ports.named[dst][2]
        value=int(src[1:],0)%(1<<(n*8))
        require(left[0]==literal(value,ports.bytes)[1],'changed move value')
        left=(resize(literal(value,n),ports.bytes)[1],*left[1:])
    # Fallthrough is independently bound even if the concrete PC happens
    # to coincide with a data literal in this instruction.
    if shape[-1]==('next',):
        successor=literal(pc+WORD,ports.bytes)[1]
        require(left[-1]==right[-1]==successor,'inconsistent fallthrough')
        equation,constants=schema(left[:-1],right[:-1],preserve_zero=left!=right)
        for side in equation[0]:side.append('v'+str(len(constants)))
        equation[1].append(8*ports.bytes)
        constants.append(successor)
    else:equation,constants=schema(left,right,preserve_zero=left!=right)
    return equation,[shape,list(inputs),constants]


class Traces:
    """Bind the same observation stream used to calculate the physical footprint."""
    def __init__(self,machine,*,reuse=True):
        self.ports=Ports(machine)
        self.reuse=reuse
        self.reused=0
        self.equations={}
        self.regions={}
        self.uses=Counter()
        self.outside=Counter()
        self.stream=sha256()
        self.roles={tuple(p):i for i,p in enumerate(machine.profile['ports'])}
        self.pending=defaultdict(Counter)
        self.types={}

    def begin(self,start):
        self.start=start
        self.templates={}
        self.steps=[]
        self.machine=sha256()

    def observe(self,pc,word,line,row,kind=None):
        require(pc==self.start+len(self.steps)*WORD,'trace coverage gap')
        self.machine.update(word.to_bytes(WORD,'little'))
        # Share only a position-independent derivation. Keep all decoded
        # effects in the key, including their order and concrete ports.
        reusable=self.reuse and kind is None and not line.startswith(('adr\t','adrp\t')) and not (
            line.startswith(('ldr\t','ldrsw\t')) and '[' not in line)
        form=(word,line,tuple(row)) if reusable else None
        if form in self.templates:
            key,shape,inputs,fixed=self.templates[form]
            binding=[shape,inputs,[*fixed,literal(pc+WORD,self.ports.bytes)[1]]]
            self.reused+=1
        else:
            result=derive(self.ports,pc,line,row)
            if result is None:
                self.unresolved(line,row,kind)
                return
            law,binding=result
            key=address(law)
            require(self.equations.setdefault(key,law)==law,'conflicting transition')
            shape,inputs,constants=binding
            if reusable and shape[-1]==('next',):
                self.templates[form]=(key,shape,inputs,constants[:-1])
        self.uses[key]+=1
        self.stream.update(bytes.fromhex(address([pc,word,key,binding])))
        self.steps.append([key,binding])

    def unresolved(self,line,row,kind):
        # Preserve the missing relation once, including register aliasing.
        # Incidence records are synthesis inputs only, never proof terms.
        opcode=line.split()[0]
        shape,slots=factor(row,kind,self.roles)
        require(expand(shape,slots)==row,'lossy unresolved effect')
        index=self.types.setdefault((opcode,shape),len(self.types))
        self.pending[self.start][index]+=1
        self.outside[opcode]+=1
        self.steps.append(None)

    def finish(self,start,code,count):
        require(start==self.start and len(self.steps)==count and count and
                self.machine.hexdigest()==code and start not in self.regions,'incomplete transition domain')
        self.templates.clear()
        if None not in self.steps:
            self.regions[start]=[code,self.steps]

    def check(self,binary,program):
        import proof_kernel
        from pathlib import Path
        require(sum(r['words'] for r in binary['regions'])==self.uses.total()+self.outside.total(),
                'unaccounted transfer')
        for r in binary['regions']:
            item=self.regions.get(r['start'])
            if item is not None:
                require(item[0]==r['code'] and len(item[1])==r['words'],'unbound transition body')
        starts={r['start'] for r in binary['regions']}
        require(starts==self.regions.keys()|self.pending.keys() and
                not self.regions.keys()&self.pending.keys() and
                sum(c.total() for c in self.pending.values())==self.outside.total(),
                'incomplete transition difference')
        kernel,source=program.equations(self.equations)
        composition=Path(__file__).with_name('Trace.lean').read_text()
        require(proof_kernel.check_kernel(composition,[
            "'Trace.frame' does not depend on any axioms",
            "'Trace.equivalent' depends on axioms: [propext]"])==kernel,'different kernels')
        ordered=sorted(self.equations)
        labels=catalog([self.equations[k] for k in ordered])
        return dict(kernel=kernel,model=address(binary['machine']),image=binary['image'],
                    composition=address(composition),source=address(source),bindings=self.stream.hexdigest(),
                    complete=len(self.regions),reused=self.reused,instructions=self.uses.total(),outside=dict(self.outside),
                    schemas=[[key,label,self.uses[key]] for key,label in zip(ordered,labels,strict=True)])

    def residual(self,unproved):
        # Each region needs the conjunction of its missing transfer laws.
        # Retain use counts, not an expansion of every instruction occurrence.
        require(unproved<=self.pending.keys(),'unclassified linked region')
        demand=Counter()
        for start in unproved:demand.update(self.pending[start])
        indices=sorted(demand)
        templates=list(self.types)
        selected=[templates[i] for i in indices]
        keys=catalog(selected) if selected else []
        slots={i:j for j,i in enumerate(indices)}
        terms=[[key,templates[i][0],demand[i]] for i,key in zip(indices,keys,strict=True)]
        consumers=[[start,sorted([slots[i],n] for i,n in self.pending[start].items())]
                   for start in sorted(unproved)]
        require(sum(n for _,_,n in terms)==sum(n for _,uses in consumers for _,n in uses),
                'lost transfer consumer')
        return dict(families=terms,regions=consumers,words=demand.total())

    def frame(self,program,region,report):
        # Projection for Trace.frame excludes the volatile results and PC.
        # Every other architectural byte must survive each individual step.
        # The final step must return through the unmodified incoming link.
        start=region['start']
        if start not in self.regions:return None
        code,steps=self.regions[start]
        require(code==region['code'] and len(steps)==region['words'] and steps,
                'foreign frame origin')
        for i,(key,(shape,inputs,values)) in enumerate(steps):
            last=i==len(steps)-1
            if shape[-1]!=(('return',) if last else ('next',)):return None
            if any(op!='define' or port not in self.ports.volatile for op,port in shape[:-1]):
                return None
            if last and (len(shape)!=1 or inputs!=[self.ports.link] or values or
                         self.equations[key][0]!=[['a0'],['a0']]):return None
            require(key in program.terms and program.terms[key]['equation']==self.equations[key],
                    'unproved resource transition')
        state=region['continuity']
        if (region['returns']!=[[len(steps)-1,'ret']] or
                state['returns']!=[[len(steps)-1,True,True,[]]] or
                state['visited']!=len(steps) or state['footprint'] or
                state['conditions'] or state['excluded'] or region['registerTransfers']):
            return None
        return ['frame',report['composition'],report['model'],report['image'],
                code,address(steps),address(sorted(self.ports.volatile))]

    def bind(self,program,owner,region,report):
        code,steps=self.regions[owner[1]]
        target=('instruction refinement',owner)
        require(target not in program.bindings and code==region['code'] and
                len(steps)==region['words'] and all(k in program.terms for k,_ in steps),
                'unverified instruction in composition')
        program.bindings[target]=['trace',report['composition'],report['model'],report['image'],steps]
