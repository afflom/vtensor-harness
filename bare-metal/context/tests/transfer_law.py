"""Project actual A64 p-code onto identities needed at a continuation.

This is a must analysis. Facts are byte-ranges carrying the incoming link,
the incoming stack pointer plus an offset, or a constant. At a join only
equal facts survive. A lost fact never establishes noninterference.
"""
from collections import deque
from hashlib import sha256
from pathlib import Path
import struct

from control import WORD, DIRECT_NAMES
from retirement import WORDS,validate_row,project,frame_basis,entry_guards
from families import OPEN, Conditional, require

LANGUAGE = 'AARCH64:LE:64:v8A'
# Ghidra SLEIGH language and compiler definitions distributed in pypcode.
REFERENCE = {
    'AARCH64.sla': '7d48076e27f5cd81d24be3dbbf21ea2e5cc3b84f9559e03e6446908d19f804c5',
    'AARCH64.cspec': '1e54d6a9e6cd98a7b9729ba79187d9f1969a61e2984378445bb67f339d439e00',
    'AARCH64.pspec': '45784c3d7374bc84aacba3707c5e21fc9b5ac36cce485167a22d72d96dde82c9',
    'AARCH64.ldefs': 'ae0450a9ff7d920d93d7e0f6e5e70095862e6e65e45740153b096454b85d10b8',
}


def location(v):
    return v.space.name, v.offset, v.size


def forget(facts, dest, modulus):
    # Invalidate all aliases, including partial stores and subregisters.
    space, pos, width = dest
    for key in tuple(facts):
        kind, at, size = key
        if kind == space and ((pos-at) % modulus < size or (at-pos) % modulus < width):
            del facts[key]


def put(facts, dest, value, modulus):
    forget(facts, dest, modulus)
    if value is not None:
        facts[dest] = value


def get(facts, src):
    return ('constant',src[1],0) if src[0]=='const' else facts.get(src)


def affine(op, left, right, modulus):
    if left is None or right is None:
        return None
    if op=='INT_ADD' and left[0]=='constant':
        left,right=right,left
    if (left[0] in ('stack','constant') or isinstance(left[0],tuple)) and right[0]=='constant':
        delta=right[1] if op=='INT_ADD' else -right[1]
        return left[0],(left[1]+delta) % modulus,left[2]|right[2]


def depend(v, mask):
    return (v[0],v[1],v[2]|mask) if v is not None and mask else v


def meet(old,new):
    # Intersect facts at joins. Take the union of their proof premises.
    return {k:depend(v,new[k][2]) for k,v in old.items() if k in new and v[:2]==new[k][:2]}


def annotate(state,mask,space=None):
    for key in state:
        if space is None or key[0]==space:
            state[key]=depend(state[key],mask)


class Machine:
    """Load the imported semantics only for linked qualification."""
    def __init__(self):
        import pypcode
        require(pypcode.__version__=='4.1.0','pypcode contract changed')
        lang=pypcode.ArchLanguage.from_id(LANGUAGE)
        folder=Path(lang.slafile_path).parent
        require({f:sha256((folder/f).read_bytes()).hexdigest() for f in REFERENCE}==REFERENCE,
                'changed SLEIGH definitions')
        self.decoder=pypcode.Context(lang)
        abi=lang.cspecs['default','default']
        self.sp=location(self.decoder.registers[abi.find('stackpointer').attrib['register']])
        self.pc=location(self.decoder.registers[lang.pspec.find('programcounter').attrib['register']])
        self.width=int(abi.find('data_organization/pointer_size').attrib['value'])
        require(self.pc[2]==self.width,'incompatible word and pointer widths')
        self.modulus=1 << (self.width*8)
        # Derive the machine's link port from the register written by
        # BL. The test instruction is an ISA definition, not guest work.
        from control import DIRECT
        encoding,=[fixed for _,fixed,_,_,kind in DIRECT if kind=='bl']
        ops=self.decoder.translate(struct.pack('<I',encoding),0).ops
        self.link=location(ops[-2].output)
        require(self.sp[2]==self.link[2]==self.width and self.link[0]=='register'
                and len({self.link,self.sp,self.pc})==3, 'aliased continuation ports')
        self.profile=dict(language=LANGUAGE,reference=REFERENCE,version=pypcode.__version__,
                          ports=[list(r) for r in (self.sp,self.link,self.pc)])

    def lift(self, body, start, transfers, operands, observe=None):
        rows=[]
        for op in self.decoder.translate(body,start).ops:
            name=op.opcode.name
            args=op.inputs
            if name=='IMARK':
                require(len(args)==1 and location(args[0])==('ram',start+len(rows)*WORD,WORD),
                        'non-total SLEIGH translation')
                rows.append([])
                continue
            out=location(op.output) if op.output else None
            require(not out or out[0] in ('register','unique'), 'implicit physical definition')
            inputs=tuple(map(location,args))
            if name=='CALLOTHER':
                inputs=(args[0].getUserDefinedOpName(),*inputs[1:])
            if name in ('LOAD','STORE'):
                require(args[0].getSpaceFromConst().name=='ram','unknown address space')
                inputs=inputs[1:]
            rows[-1].append((name,out,inputs))
        require(len(rows)*WORD==len(body),'SLEIGH skipped trailing words')
        calls=[]
        control_ops={name:'CBRANCH' for name in DIRECT_NAMES}
        control_ops.update(bl='CALL',blr='CALLIND',br='BRANCHIND',ret='RETURN',
                           brk='BRANCHIND',b='BRANCH')
        for i,row in enumerate(rows):
            pc=start+i*WORD
            kind,target=transfers.get(pc,(None,None))
            word,=struct.unpack_from('<I',body,i*WORD)
            validate_row(word,row)
            if observe is not None:
                observe(pc,word,row,kind)
            control=[]
            for j,(name,_,args) in enumerate(row):
                if name in ('BRANCH','CBRANCH','BRANCHIND','CALL','CALLIND','RETURN'):
                    if kind is None and name=='CBRANCH' and args[0][:2]==('ram',pc+WORD):
                        row[j]=('SKIP',None,())
                        continue
                    if args[0][0]=='const':
                        require(0<args[0][1]<=len(row)-j,'nonlinear local p-code loop or exit')
                        continue  # forward micro-op, handled conservatively below
                    control.append((name,args[0][1] if args[0][0]=='ram' else None))
            if kind is None:
                require(not control,('unexpected SLEIGH transfer',pc,control))
                continue
            require(kind in control_ops,'unclassified SLEIGH transfer')
            opcode=control_ops[kind]
            require(control==[(opcode,target)] and row[-1][0]==opcode,
                    ('transfer mismatch',pc,kind,control))
            if kind in ('br','blr','ret'):
                parts=operands[pc].split()
                expected=self.link if parts==['ret'] else location(self.decoder.registers[parts[-1]])
                source=('COPY',self.pc,(expected,))
                require(row[:-1]==[source] if kind!='blr' else row[:-2]==[source],
                        ('register transfer operand mismatch',pc))
                require(row[-1][2]==(self.pc,),('indirect control port',pc))
            if kind in ('bl','blr'):
                require(row[-2]==('INT_ADD',self.link,(('const',pc,self.width),
                            ('const',WORD,self.width))),('unjustified call link',pc))
                calls.append(i)
        return rows,calls

    def signed(self,offset):
        sign=self.modulus//2
        return (offset^sign)-sign

    def step(self, before, row, dependency, project=None, *, retirement=None, refer=None):
        state=before.copy()
        target=None
        signed=self.signed
        # No unconditional value from a conditionally executed micro-op.
        local=any(name=='SKIP' or (name in ('BRANCH','CBRANCH') and args[0][0]=='const') for name,_,args in row)
        for micro,(name,dst,args) in enumerate(row):
            if name=='CALLOTHER':
                if project is not None:
                    project(micro,name,None,None)
                    # A validated local monitor or ordering action has no
                    # explicit register/RAM write. The program still owes
                    # the system-site and entry conditions at this PC.
                    if retirement is None:
                        state.clear()
                    else:
                        require(retirement['event'][0]==args[0],'wrong retirement at placement')
                else:
                    annotate(state,dependency(('external',args[0])))
            if name=='RETURN':
                target=get(state,args[0])
            if name in ('CALL','CALLIND'):
                # Conditional only on a settled call restoring SP and
                # preserving live slots. No other register is presumed saved.
                state={k:v for k,v in state.items() if k==self.sp or k[0]=='slot'}
                sp=state.get(self.sp)
                frame=signed(sp[1]) if sp and sp[0]=='stack' else None
                if project is not None:
                    project(micro,name,None,None if local else frame)
                for key in state:
                    slot=(signed(key[1]),key[2]) if key[0]=='slot' else ()
                    state[key]=depend(state[key],dependency(('callee',frame,*slot)))
            value=None
            if name in ('STORE','LOAD'):
                base=get(state,args[0])
                size=dst[2] if dst else args[1][2]
                if project is not None:
                    # Never assume a reload preserves an address. A byte
                    # reconstructed from memory has its own ownership premise.
                    offset=signed(base[1]) if not local and base and base[0]=='stack' else None
                    project(micro,name,size,offset)
                    if refer is not None and not local and base and isinstance(base[0],tuple):
                        refer(micro,base[0],signed(base[1]))
                elif base is not None and base[0]=='stack':
                    slot=('slot',base[1],size)
                    offset=signed(base[1])
                    if name=='STORE':
                        stored=None if local else get(state,args[1])
                        if stored is not None:
                            stored=depend(stored,dependency(('save',offset,size,micro)))
                        put(state,slot,stored,self.modulus)
                        # Preserving a disjoint slot also depends on the address.
                        annotate(state,base[2],'slot')
                    else:
                        value=depend(state.get(slot),base[2])
                        if value is not None:
                            value=depend(value,dependency(('reload',offset,size,micro)))
                elif name=='STORE' and any(k[0]=='slot' for k in state):
                    if local:
                        # A skipped or path-defined address may hide a direct
                        # overlap. No slot identity survives this uncertainty.
                        state={k:v for k,v in state.items() if k[0]!='slot'}
                    else:
                        for key in state:
                            if key[0]=='slot':
                                state[key]=depend(state[key],dependency(
                                    ('alias',signed(key[1]),key[2],micro,args[1][2])))
            if dst:
                if name=='COPY' and dst[2]==args[0][2]:
                    value=get(state,args[0])
                if name in ('INT_ADD','INT_SUB') and dst[2]==self.width:
                    value=affine(name,get(state,args[0]),get(state,args[1]),self.modulus)
                if name=='INT_LEFT' and dst[2]==self.width:
                    base,count=(get(state,arg) for arg in args)
                    if base and count and base[0]==count[0]=='constant':
                        amount=count[1]
                        n=(base[1] << amount) % self.modulus if amount<self.width*8 else 0
                        value=('constant',n,base[2]|count[2])
                if value and dst[2]!=self.width:
                    value=None
                put(state,dst,None if local else value,self.modulus)
        # SLEIGH temporaries are instruction-local, regardless of offset.
        return {k:v for k,v in state.items() if k[0]!='unique'},target

    def solve(self, body, start, transfers, operands, sinks, observe=None):
        rows,calls=self.lift(body,start,transfers,operands,observe)
        stop=start+len(body)
        edges={}
        for i in range(len(rows)):
            pc=start+i*WORD
            kind,dest=transfers.get(pc,(None,None))
            successors=[]
            if kind not in ('br','b','ret','brk') and pc not in sinks and pc+WORD<stop:
                successors.append(pc+WORD)
            if dest is not None and kind!='bl' and start<=dest<stop:
                successors.append(dest)
            edges[pc]=successors
        link=('link',0,0)
        stack=('stack',0,0)
        states={start:{self.link:link,self.sp:stack}}
        # A linker island can branch back into a region. Never silently
        # omit the returning edge or carry pre-island facts through it.
        # Entry through the first instruction is already quantified.
        for pc,(kind,dest) in transfers.items():
            if (pc<start or pc>=stop) and dest is not None and start<dest<stop:
                require(kind=='b' and dest in edges,'invalid external resumption')
                states[dest]={}
        # A second projection of the same transfer tracks addresses
        # independent of memory contents. It assumes only an ordinary
        # resumption restores SP. Each such dependency remains explicit.
        entry={pc:dict(s) for pc,s in states.items()}
        # The operand is the incoming value, never a grant. Use SLEIGH byte
        # coordinates, including all input aliases invalidated by a write.
        # An external edge into the interior receives no entry facts.
        for row in rows:
            for name,_,args in row:
                for key in args:
                    if isinstance(key,tuple) and key[0]=='register' and key[2]==self.width and key not in (self.sp,self.pc):
                        entry[start][key]=(key,0,0)
        def reach(points,project):
            queue=deque(points)
            while queue:
                pc=queue.popleft()
                index=(pc-start)//WORD
                after,_=self.step(points[pc],rows[index],lambda _:0,project,
                                  retirement=placements.get(index))
                for dst in edges[pc]:
                    prior=points.get(dst)
                    common=after if prior is None else meet(prior,after)
                    if prior!=common:
                        points[dst]=common
                        queue.append(dst)
        # lift has reconciled the actual effect and operands. Use that
        # fact only in the address projection. The continuation slice
        # must continue to demand each external frame witness.
        admitted=[[i,word] for i,(word,) in enumerate(struct.iter_unpack('<I',body))
                  if word in WORDS]
        placements={i:WORDS[word] for i,word in admitted if WORDS[word]['event']}
        reach(entry,lambda *_:None)
        footprint=[]
        addresses=[]
        outgoing=[]
        for i,row in enumerate(rows):
            point=entry.get(start+i*WORD)
            def include(step,op,size,offset):
                footprint.append([i,step,op,size,str(offset) if point is not None and offset is not None else None])
            def refer(step,port,offset):
                if point is not None:
                    addresses.append([i,step,list(port),str(offset)])
            after,_=self.step(point or {},row,lambda _:0,include,retirement=placements.get(i),refer=refer)
            pc=start+i*WORD
            kind,dst=transfers.get(pc,(None,None))
            def send(op,target,facts):
                # A call writes the link before entry. A tail branch
                # preserves it. Only positive symbolic facts travel.
                bindings=[]
                for port,(base,offset,_) in sorted(facts.items()):
                    if port[0]!='register' or port==self.pc or (port==self.link and op in ('bl','blr')):
                        continue
                    if base=='stack' or isinstance(base,tuple):
                        bindings.append([list(port),list(self.sp if base=='stack' else base),str(self.signed(offset))])
                outgoing.append([i,op,target,bindings])
            if kind in ('bl','blr','br') or (dst is not None and not start<=dst<stop):
                send(kind,dst,point or {})
            if pc+WORD==stop and kind not in ('br','b','brk','ret') and pc not in sinks:
                send('next',stop,after if point is not None else {})
        del entry
        reach(states,None)
        # Recheck every edge against the fixed point. Missing results and
        # dynamic entrances never become a vacuous return proof.
        # Build dependency edges only after location identity stabilizes.
        # A loop is one graph, not a repeated expansion of its histories.
        paths={}
        roots=[]
        for i,row in enumerate(rows):
            pc=start+i*WORD
            kind,_=transfers.get(pc,(None,None))
            if pc not in states:
                if kind=='ret':
                    roots.append((i,False,False,()))
                continue
            labels={}
            def label(x):
                return 1 << labels.setdefault(x,len(labels))
            tagged={k:depend(v,label((pc,k))) for k,v in states[pc].items()}
            after,target=self.step(tagged,row,lambda reason:label((i,*reason)))
            names=list(labels)
            def sources(mask):
                while mask:
                    bit=mask & -mask
                    yield names[bit.bit_length()-1]
                    mask ^= bit
            for dst in edges[pc]:
                for key,value in states[dst].items():
                    require(key in after and after[key][:2]==value[:2], 'unstable transfer fact')
                    paths.setdefault((dst,key),set()).update(sources(after[key][2]))
            if kind=='ret':
                sp=after.get(self.sp)
                lr=target is not None and target[:2]==link[:2]
                balanced=sp is not None and sp[:2]==stack[:2]
                mask=target[2]|sp[2] if lr and balanced else 0
                roots.append((i,lr,balanced,list(sources(mask))))
        conditions=[]
        indices={}
        exits=[]
        for i,lr,balanced,pending in roots:
            reached=set()
            effects=set()
            while pending:
                key=pending.pop()
                if key in reached:
                    continue
                reached.add(key)
                if isinstance(key[1],str):
                    effects.add(key)
                else:
                    require(key[0]==start or key in paths,'unsupported entry premise')
                    pending.extend(paths.get(key,()))
            for key in sorted(effects):
                if key not in indices:
                    indices[key]=len(conditions)
                    conditions.append(list(key))
            exits.append([i,lr,balanced,sorted(indices[k] for k in effects)])
        excluded=[i for i in calls if start+i*WORD in sinks]
        return dict(admitted=admitted,calls=calls,excluded=excluded,returns=exits,conditions=conditions,visited=len(states),footprint=footprint,addresses=addresses,outgoing=outgoing)


def separated_family(width):
    """Projection of the exact backwards slice, conditional on its environment.

    A slot at the same offset in another frame is not a shared value.
    The linked fixed point supplies reaching definitions on every path,
    including loop backedges. Membership alone cannot establish dominance.
    """
    def apply(env):
        owner,claim=env
        binding,code,uses=claim
        saved=set()
        loaded=set()
        unresolved=False
        for pc,kind,*args in uses:
            if kind=='alias':
                unresolved=True
                continue
            offset,size,micro=args
            require(kind in ('save','reload') and size==width and micro>=0,'invalid slot use')
            (saved if kind=='save' else loaded).add((offset,size))
        require(saved and saved==loaded,'unmatched slot definition and consumer')
        if unresolved:
            return Conditional(claim,(('live write exclusion',owner),))
        return [binding,code,uses]
    return apply


def relative_family(ports):
    """Normal-entry identity only. Never infer a caller from an equal link."""
    def apply(env):
        link,stack=env
        return ports if link and stack else OPEN
    return apply


def destination_family(ports):
    def apply(env):
        operation,profile=env
        require(profile==ports,'changed return representation')
        return operation
    return apply


def calls_family(width):
    def apply(env):
        start,indices=env
        return [start+(i+1)*width for i in indices]
    return apply


def relationships(program,binary,transfers,sinks,laws,need,binding):
    profile=binary['machine']
    require(profile['language']==LANGUAGE and profile['reference']==REFERENCE
            and profile['version']=='4.1.0','unadmitted physical semantics')
    ports=profile['ports']
    require(len(ports)==3 and len({tuple(p) for p in ports})==3 and
            all(kind=='register' and addr>=0 and size*8==int(LANGUAGE.split(':')[2]) for kind,addr,size in ports),
            'unresolved continuation ports')
    # No BL or return instruction proves who may enter the site. In
    # particular boot, core launches, interrupts and foreign branch targets
    # cannot be treated as ordinary calls by stipulation.
    entrances=[[pc,op] for pc,(op,_) in sorted(transfers.items()) if op in ('br','blr','ret')]
    # Resumption is a possible entrance. Its contract is derived from
    # control and the machine ports, independent of any inferred address,
    # placement or settlement. Dead continuations require proof over the
    # actual linked subgraph. A returning call must restore its input SP.
    resumes=dict(restoreSPOnResumption=ports[0],calls=[
        [pc,op,target,pc+WORD,pc in sinks] for pc,(op,target) in sorted(transfers.items())
        if op in ('bl','blr')])
    need('entry and exception authority',program,
         [binding,binary['control'],binary['launches'],binary['mappings'],ports,entrances,
          entry_guards(binary['regions']),resumes])
    from authority import Frames
    ordinary=(('entry and exception authority',program),)
    for region in binary['regions']:
        require(region['retirements']==project(region['system'],region['continuity']),
                'changed retirement projection')
    frames=Frames(program,binary['regions'],transfers,ports[0][2])
    for r in binary['regions']:
        start=r['start']
        owner=(program,start)
        report=r['continuity']
        require(set(report)=={'admitted','calls','excluded','returns','conditions','visited','footprint','addresses','outgoing'} and
                0<report['visited']<=r['words'],'invalid transfer image')
        ops={i:transfers[start+i*WORD] for i in range(r['words']) if start+i*WORD in transfers}
        calls=[i for i,(kind,_) in ops.items() if kind in ('bl','blr')]
        require(calls==report['calls'],'missing or additional link writes')
        require([i for i in calls if start+i*WORD in sinks]==report['excluded'],
                'unproved nonreturning call')
        if calls:
            laws.instance('call continuation',owner,[start+i*WORD+WORD for i in calls],
                          WORD,[start,report['calls']])
        require([i for i,_ in r['returns']]==[row[0] for row in report['returns']],
                'changed continuation coverage')
        uses=report['conditions']
        require(len(set(map(tuple,uses)))==len(uses),'aliased frame premise')
        accesses={i for i,_ in r['accesses']}
        labels={}
        ports_by_effect={}
        for idx,(i,kind,*args) in enumerate(uses):
            require(type(i) is int and 0<=i<r['words'],'misplaced frame premise')
            site=(program,start+i*WORD)
            if kind=='callee':
                require(i in calls and len(args) in (1,3) and
                        (args[0] is None or type(args[0]) is int) and
                        (len(args)==1 or (type(args[1]) is int and args[2]==ports[0][2])),
                        'unbound call premise')
                label='callee frame'
            elif kind=='external':
                require(len(args)==1 and type(args[0]) is str and args[0],'unbound user op')
                label='external frame effect'
            elif kind in ('alias','save','reload'):
                require(i in accesses and ((kind=='alias' and len(args)==4 and
                    all(type(a) is int for a in args) and args[1]==ports[0][2] and
                    args[2]>=0 and args[3]>0) or
                    (kind in ('save','reload') and len(args)==3 and type(args[0]) is int
                     and args[1]==ports[0][2] and type(args[2]) is int and args[2]>=0)),'unbound memory premise')
                label='stack separation'
            else:
                raise ValueError('unknown frame premise')
            labels[idx]=(label,owner)
            ports_by_effect.setdefault(label,[]).append([site[1],kind,*args])
        # These are universally quantified contracts over the recorded
        # sites in one owner. Coordinates and operand order stay visible.
        frontier=[('indirect targets',(program,start+j*WORD))
                  for j,(kind,_) in ops.items() if kind in ('br','blr')]
        frontier.extend(('exception or system effect',(program,start+j*WORD)) for j,_,_ in r['system'])
        for label,instances in ports_by_effect.items():
            claim=[binding,r['code'],instances]
            if label=='callee frame':
                frames.resolve(owner,claim,laws,frontier)
                continue
            if label=='external frame effect':
                laws.instance(label,owner,claim,frame_basis(r,instances),[program,claim],
                              [*frontier,('physical ownership',owner)],under=ordinary)
                continue
            premises=frontier+[('memory authority',owner),('physical ownership',owner),
                                ('entry and exception authority',program)]
            premises.extend((other,owner) for other in ports_by_effect if other!=label)
            frames.guard(owner,instances)
            laws.instance(label,owner,claim,ports[0][2],[owner,claim],premises)
        seen=set()
        for (index,op),(i,lr,sp,dependencies) in zip(r['returns'],report['returns'],strict=True):
            coordinate=(program,start+index*WORD)
            require(type(lr) is bool and type(sp) is bool and i==index and
                    dependencies==sorted(set(dependencies)) and
                    all(type(j) is int and j in labels for j in dependencies)
                    and (not dependencies or lr and sp),'invalid continuation derivation')
            seen.update(dependencies)
            premises=list(dict.fromkeys(labels[j] for j in dependencies))
            # A dynamic branch can enter an epilogue with a state absent
            # from the direct graph, including after a clobber of the link.
            premises.extend(frontier)
            if ('callee frame',owner) in premises:
                premises.append(('call continuation',owner))
            if ('stack separation',owner) in premises:
                premises.append(('memory authority',owner))
            laws.instance('relative return',coordinate,ports,ports,[lr,sp],premises,under=ordinary)
            laws.instance('return target',coordinate,op,ports,[op,ports],
                          [('relative return',coordinate),('entry and exception authority',program)])
        require(seen==set(labels),'unused frame premise')
    frames.require_guards(need,binding)
    return frames.sites
