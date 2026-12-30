"""Independent A64 entry verifier. Inspect linked bytes, including literal
relocations and branch destinations. No source strings or assembler output
from the JS compiler participate in the proof of the physical boundary."""
import struct
from hashlib import sha256


def require(condition, name):
    if not condition:
        raise ValueError('A64 entry: '+name)


def signed(n, bits):
    return n-(1<<bits) if n>>(bits-1) else n


def symbols(elf):
    start,ph,sh = struct.unpack_from('<QQQ',elf,24)
    stride,count,size,length,strings = struct.unpack_from('<5H',elf,54)
    require((stride,size)==(56,64),'directory')
    sections = [struct.unpack_from('<IIQQQQIIQQ',elf,sh+i*size) for i in range(length)]
    def data(s):
        return elf[s[4]:s[4]+s[5]]
    names = data(sections[strings])
    def section(name):
        match, = [s for s in sections if names.startswith(name+b'\0',s[0])]
        return match
    text = section(b'.text')
    bss = section(b'.bss')
    stack = section(b'.prism.stack')
    require(text[1:3]==(1,6) and bss[1]==stack[1]==8 and bss[2]&3==3,'section rights')
    loads = [struct.unpack_from('<II6Q',elf,ph+i*stride) for i in range(count)]
    loads = [r for r in loads if r[0]==1]
    require(any(r[1]==5 and r[2]==text[4] and r[3]==r[4]==text[3] and
                r[5]==text[5] for r in loads),'code load')
    lo,hi = bss[3],bss[3]+bss[5]
    require(lo%8==hi%8==0 and lo<=hi<=stack[3] and
            any(r[1]==6 and r[3]==r[4] and r[3]+r[5]<=lo and hi<=r[3]+r[6]
                for r in loads),'zero domain')
    table = section(b'.symtab')
    labels = data(sections[table[6]])
    funcs = {}
    for i,info,_,index,addr,n in struct.iter_unpack('<IBBHQQ',data(table)):
        if info==0x12 and index==sections.index(text):
            label = labels[i:labels.index(0,i)].decode()
            require(label not in funcs,'duplicate code symbol')
            funcs[label]=(addr,n)
    return start,funcs,text,(lo,hi)


# The instruction fields below are decoded against DDI 0487 and IHI 0069,
# independently of the register allocator and the assembler. The ABI uses
# X0 for a single input or result and scratch registers for live MMIO values.
OBSERVATIONS=('ticks','frequency','dma','publish','distribute','listen','signal','claim','complete')


def observation(name,take,temp,doorbell):
    def load(offset):
        return temp(take(0xb9400000 | offset<<8,31)&31)
    def store(offset,r):
        take(0xb9000000 | offset<<8 | r)
    def wait(offset,bit):
        r=load(offset)
        take(0x3707ffe0 | bit<<19 | r)   # TBNZ back to the owned read
    def set_bit(r,bit):
        take(0x32000000 | (-bit%32)<<16 | r<<5 | r)
    def value(n):
        return temp(take(0x52800000 | n<<5,31)&31)
    isb,dsb=0xd5033fdf,0xd5033f9f
    require(0<=doorbell<16,'invalid SGI')
    if name=='distribute':
        r=load(0)
        set_bit(r,4)
        set_bit(r,1)
        store(0,r)
        wait(0,31)
    elif name=='listen':
        take(0xd50342df)               # DAIFSet.I
        take(isb)
        r=load(0x14)
        take(0x121e7800 | r<<5 | r)   # clear ProcessorSleep
        store(0x14,r)
        wait(0x14,2)
        take(0x91404000)              # advance to this SGI frame
        r=load(0x80)
        set_bit(r,doorbell)
        store(0x80,r)
        store(0x280,value(1<<doorbell))
        store(0x100,value(1<<doorbell))
        take(0xd518cca0 | value(1))  # SRE
        take(isb)
        take(0xd518cc9f)             # combined EOI and deactivate
        take(0xd5184600 | value(255))
        take(0xd518cce0 | value(1))
        take(isb)
    elif name=='signal':
        take(0xd5033a9f)             # DSB ISHST before publishing pending
        take(0x91404000)
        store(0x200,value(1<<doorbell))
    else:
        laws={'ticks':(isb,0xd53be040),'frequency':(0xd53be000,),
              'dma':(0xd5033fbf,),'publish':(dsb,),
              'claim':(dsb,0xd503207f,0xd538cc00,0xf100001f | 1020<<10,
                       0x54000002 | ((-4)&0x7ffff)<<5),
              'complete':(dsb,0xd518cc20,isb)}
        for word in laws[name]:
            take(word)
    take(0xd65f03c0)


def verify(elf,profile,layout):
    origin,funcs,text,bss = symbols(elf)
    board = profile['processor']
    uart = profile['uart']
    base = text[3]
    require(origin==base==funcs[profile['memory']['entry']][0],'reset vector')
    def read(addr,n):
        require(base<=addr<addr+n<=base+text[5],'fetch domain')
        pos = addr-base+text[4]
        return elf[pos:pos+n]
    report = {}
    pointers = set()
    def check(name):
        address,n = funcs[name]
        require(address%4==0 and n%4==0,'alignment')
        code = read(address,n)
        words = struct.unpack('<'+'I'*(n//4),code)
        pc = address
        def take(fixed,variable=0):
            nonlocal pc
            i=(pc-address)//4
            require(i<len(words) and words[i]&~variable==fixed,name+' instruction '+str(i))
            pc+=4
            return words[i]
        def temp(r):
            require(r in board['volatile'] and 0<r<16,'unauthorized scratch')
            return r
        def literal(expected,destination=None):
            ip=pc
            op=take(0x58000000,0xffffff)
            target=ip+4*signed((op>>5)&0x7ffff,19)
            require(target%8==0 and int.from_bytes(read(target,8),'little')==expected,'literal')
            pointers.add(target)
            reg=op&31
            if destination is None:
                return temp(reg)
            require(reg==destination,'literal destination')
        def branch(target):
            ip=pc
            op=take(0x14000000,0x3ffffff)
            require(ip+4*signed(op&0x3ffffff,26)==target,'branch destination')
        def feature():
            # MRS CPACR_EL1, ORR with FPEN=11 only, MSR same register, ISB.
            r=temp(take(0xd5381040,31)&31)
            take(0xb26c0400|r<<5|r)
            take(0xd5181040|r)
            take(0xd5033fdf)
        def memory():
            # The unsigned guard skips the empty domain. Each back edge
            # advances by a whole element. The final write ends at hi.
            a,b=map(literal,bss)
            require(a!=b,'aliased endpoints')
            top=pc
            take(0xeb00001f|b<<16|a<<5)
            take(0x54000062)
            take(0xf800841f|a<<5)
            branch(top)
        def serial():
            a=literal(uart['base'])
            take(0xb900001f|a<<5|uart['control']<<8)
            for field,value in [('format',uart['mode']),('control',uart['enabled']|uart['tx']|uart['rx'])]:
                b=temp(take(0x52800000|value<<5,31)&31)
                require(a!=b,'aliased MMIO value')
                take(0xb9000000|uart[field]<<8|a<<5|b)
        if name in ('reset','prism_worker_boot'):
            primary=name=='reset'
            r=literal(layout[0]) if primary else temp(take(0xf9400000,31)&31)
            take(0x9100001f|r<<5)
            todo={'vector':feature}
            if primary:
                todo.update(initial=memory,serial=serial)
            completed=[]
            while todo:
                require(pc<address+n,'missing effect')
                word=words[(pc-address)//4]
                if word&~31==0xd5381040:
                    effect='vector'
                else:
                    effect='initial' if 'initial' in todo else 'serial'
                require(effect in todo and set(board['relations'][effect])<=set(completed),'entry dependency')
                todo.pop(effect)()
                completed.append(effect)
            dest='start' if primary else 'prism_worker'
            branch(funcs[dest][0])
        elif name in ('prism_receive','prism_transmit'):
            receive=name=='prism_receive'
            a=literal(uart['base'])
            b=temp(take(0xb9400000|a<<5|uart['flags']<<8,31)&31)
            require(a!=b,'overwritten port')
            flag=uart['empty' if receive else 'full']
            require(flag>0 and flag&(flag-1)==0,'status bit')
            # TBNZ back to the status read, then precisely one data transfer.
            take(0x3707ffe0|(flag.bit_length()-1)<<19|b)
            take((0xb9400000 if receive else 0xb9000000)|a<<5)
            take(0xd65f03c0)
        elif name=='prism_affinity':
            take(0xd53800a0)
            r=literal(0xff00ffffff)
            take(0x8a000000|r<<16)
            take(0xd65f03c0)
        elif name=='prism_halt':
            take(0xd503207f)
            branch(address)
        elif name.removeprefix('prism_') in OBSERVATIONS:
            observation(name[6:],take,temp,profile['irq']['doorbell'])
        else:
            identifier,arity={'prism_on':(0xc4000003,3),'prism_status':(0xc4000004,2),
                              'prism_off':(0x84000002,0)}[name]
            # Register moves must preserve all SMCCC arguments until HVC.
            for i in range(arity,0,-1):
                take(0xaa0003e0|(i-1)<<16|i)
            literal(identifier,0)
            if name!='prism_status':
                take(0xd5033f9f)
            take(0xd4000002)
            take(0xd65f03c0)
        require(pc==address+n,'unaccounted instruction')
        report[name]=dict(address=address,instructions=len(words),sha256=sha256(code).hexdigest())
    for label in ('reset','prism_worker_boot','prism_receive','prism_transmit','prism_affinity',
                  'prism_halt','prism_on','prism_off','prism_status'):
        check(label)
    for label in OBSERVATIONS:
        check('prism_'+label)
    end=origin
    for lo,size in sorted(funcs[name] for name in report):
        require(lo==end,'entry gap or overlap')
        end+=size
    pool=(end+7)&~7
    require(pointers==set(range(pool,pool+len(pointers)*8,8)),'unbound literal pool')
    for target in ('start','prism_worker'):
        lo,size=funcs[target]
        require(size and lo>=pool+len(pointers)*8 and lo+size<=base+text[5],'invalid continuation')
    return dict(functions=report,zeroBytes=bss[1]-bss[0],literalBytes=len(pointers)*8,
                literalSha256=sha256(read(pool,len(pointers)*8)).hexdigest())
