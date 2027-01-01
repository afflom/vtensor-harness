"""Independent linked owner and interval accounting checks.

The owner check treats the AArch64 ABI, stack and panic targets as trusted.
The graph must reach the affinity proof before any non-stack store. On the
foreign edge, no non-stack store or normal successful grant is admissible.
"""
import json
import re
import subprocess
from pathlib import Path
from copy import deepcopy
from hashlib import sha256
from instructions import decode
from processor import symbols,placement
from dma import branch

def require(ok,reason):
    if not ok:
        raise ValueError(reason)

def guard(code,entry,owner,panics,release,helpers):
    # Analyze a helper once under its only legal input authority. Callers
    # resume with the same authority. Never assume that recursion terminates.
    calls={}
    helper=entry in helpers
    pending=[(entry,'primary' if helper else 'unbound')]
    seen=set()
    guards=set()
    effects=set()
    terminals=set()
    while pending:
        pc,state=pending.pop()
        if (pc,state) in seen:
            continue
        seen.add((pc,state))
        require(pc in code,'unresolved control')
        inst=code[pc]
        op=inst[0]
        if state=='observed':
            require(op in ('cbz','cbnz') and inst[1]=='x0','owner predicate')
            targets=(branch(pc,inst),pc+4)
            if op=='cbnz':
                targets=targets[::-1]
            guards.add(pc)
            pending.extend(zip(targets,('primary','foreign')))
            continue
        if op=='bl':
            target=branch(pc,inst)
            if target==owner:
                require(state=='unbound','repeated acquisition')
                state='observed'
                guards.add(pc)
            elif target in helpers:
                require(state=='primary','unowned index')
                calls[pc]=target
            else:
                require(target in panics and state in ('primary','foreign'),'unbound call')
                if state=='foreign':
                    require(release,'unexpected foreign abort')
                    terminals.add(state)
                continue
        elif op=='ret':
            require(state in ('primary','null'),'foreign success')
            terminals.add(state)
            continue
        elif op in ('br','blr','eret','brk'):
            raise ValueError('unbound exit')
        elif state!='primary':
            if op in ('str','stp','ldr','ldp'):
                require(any(a.startswith('[sp') for a in inst),'foreign access')
                require(not (op.startswith('ld') and 'x0' in inst),'foreign result')
            elif op=='sub':
                require(state=='unbound' and inst[1:3]==['sp','sp'] and inst[3].startswith('#'),'stack frame')
            elif op in ('adrp','add','mov','adr','nop'):
                if inst[1:2]==['x0'] and not release:
                    require(inst==['mov','x0','xzr'] and state=='foreign','non-null outcome')
                    guards.add(pc)
                    state='null'
                require(inst[1:2]!=['w0'],'aliased foreign result')
            else:
                raise ValueError(('unverified foreign instruction',pc-entry,inst,state))
        elif op=='b':
            target=branch(pc,inst)
            if target in helpers and target!=entry:
                calls[pc]=target
                terminals.add(state)
            else:
                pending.append((target,state))
            continue
        elif op.startswith('b.') or op in ('cbz','cbnz','tbz','tbnz'):
            pending.append((branch(pc,inst),state))
        elif op.startswith('st') and not any(a.startswith('[sp') for a in inst):
            effects.add(pc)
        pending.append((pc+4,state))
    expected={'primary'} if helper else {'primary','foreign' if release else 'null'}
    require(effects and terminals==expected,'missing owner outcome')
    return guards,effects,calls

def frame_bytes(code,entry,panics,helpers):
    """Derive the frame from every reached SP adjustment and normal exit."""
    offsets={}
    pending=[(entry,0)]
    high=0
    while pending:
        pc,depth=pending.pop()
        if pc in offsets:
            require(depth==offsets[pc],'inconsistent stack join')
            continue
        offsets[pc]=depth
        inst=code[pc]
        op=inst[0]
        if any('sp' in part for part in inst):
            if op in ('add','sub') and inst[1:3]==['sp','sp']:
                require(len(inst)==4 and inst[3].startswith('#'),'dynamic stack')
                depth+=(1 if op=='sub' else -1)*int(inst[3][1:],0)
            elif op in ('str','stp','ldr','ldp'):
                if inst[-1].endswith(']!'):
                    require(inst[-2]=='[sp' and inst[-1].startswith('#-'),'unknown preindex')
                    depth-=int(inst[-1][1:-2],0)
                elif inst[-2]=='[sp]':
                    require(inst[-1].startswith('#'),'unknown postindex')
                    depth-=int(inst[-1][1:],0)
                else:
                    require(inst[-1]=='[sp]' or inst[-2]=='[sp','unknown stack access')
            else:
                require(op=='mov' and inst[2]=='sp' and inst[1]!='sp','unknown stack operation')
            require(depth>=0 and depth%16==0,'invalid AAPCS64 frame')
            high=max(high,depth)
        if op=='ret':
            require(depth==0,'unreleased frame')
            continue
        if op=='bl' and branch(pc,inst) in panics:
            continue
        if op=='b':
            dest=branch(pc,inst)
            if dest in helpers and dest!=entry:
                require(depth==0,'retained tail frame')
            else:
                pending.append((dest,depth))
            continue
        if op.startswith('b.') or op in ('cbz','cbnz','tbz','tbnz'):
            pending.append((branch(pc,inst),depth))
        pending.append((pc+4,depth))
    return high


def stack_bound(result,bits,capacity):
    # Balanced trees have height < 2*bits. One extra invocation can
    # inspect the empty child. Charge a tail transfer conservatively.
    entries={v['address']:v for family in ('regions','helpers') for v in result[family].values()}
    def maximum(addr,path):
        require(addr not in path,'unranked mutual recursion')
        v=entries[addr]
        children={target for _,target in v['calls']}
        recursive=addr in children
        if recursive:
            require(addr in {result['helpers'][n]['address'] for n in ('patch','first')},
                    'unproved depth')
        count=2*bits if recursive else 1
        return count*v['frameBytes']+max((maximum(child,path|{addr}) for child in children-{addr}),default=0)
    peak=max(maximum(v['address'],set()) for v in result['regions'].values())
    require(peak<=capacity,'index alone exceeds stack')
    return dict(wordBits=bits,capacity=capacity,allocatorBytes=peak)


def authorities(incoming,roots,code,owner,calls):
    """Prove a disjunction of successful authority edges at every join.

    A test issues credit only on its zero edge and only when *all* of its
    incoming edges are returns from the authority operation. Interior
    branches, foreign edges and cycles cannot introduce a grant.
    """
    from collections import defaultdict,deque
    from control import WORD
    resolved={}
    pending={}
    consumed=defaultdict(set)
    todo=list(calls)
    ready=deque()
    while todo:
        at=todo.pop()
        if at in pending:
            continue
        parents=incoming.get(at)
        require(parents and at not in roots,'unbound inline entry')
        waiting=set()
        pending[at]=waiting
        resolved[at]=set()
        for pc,jump in parents:
            inst=code[pc]
            op=inst[0]
            if op in ('cbz','cbnz') and inst[1]=='x0':
                require(jump==(op=='cbz'),'foreign inline edge')
                guard=pc-WORD
                require(pc not in roots and incoming.get(pc)=={(guard,False)}
                        and code[guard][0]=='bl' and branch(guard,code[guard])==owner,
                        'unbound affinity result')
                resolved[at].add(guard)
            else:
                require(op in ('mov','adr','adrp','add','lsl','nop','b'),
                        'unsupported effect before inline grant')
                waiting.add(pc)
                consumed[pc].add(at)
                todo.append(pc)
        if not waiting:
            ready.append(at)
    while ready:
        pc=ready.popleft()
        require(resolved[pc],'empty authority set')
        for use in consumed[pc]:
            resolved[use].update(resolved[pc])
            pending[use].remove(pc)
            if not pending[use]:
                ready.append(use)
    require(not any(pending.values()),'cyclic inline authority')
    return {pc:(sorted(resolved[pc]),target) for pc,target in calls.items()}


def inlined_guards(data,text,names,dis,owner,helpers,entrypoints):
    """Recover every direct predecessor, assuming no indirect interior entry."""
    from collections import defaultdict
    from control import WORD
    incoming=defaultdict(set)
    roots=set()
    calls={}
    code={}
    for row in names:
        words=row.split()
        if len(words)<4 or words[2].lower()!='t':
            continue
        start,size=int(words[0],16),int(words[1],16)
        if not size:
            continue
        roots.add(start)
        at=text[4]+start-text[3]
        ops={start+WORD*i:line.replace(',',' ').split()
             for i,line in enumerate(dis(data[at:at+size],start))}
        for pc,inst in ops.items():
            require(code.setdefault(pc,inst)==inst,'conflicting inline operation')
            op=inst[0]
            if op not in ('b','br','ret','brk'):
                incoming[pc+WORD].add((pc,False))
            if op not in ('bl','b','cbz','cbnz','tbz','tbnz') and not op.startswith('b.'):
                continue
            target=branch(pc,inst)
            incoming[target].add((pc,True))
            if start in helpers or target not in helpers:
                continue
            require(op=='bl' and target in entrypoints,'unexpected helper caller')
            calls[pc]=target
    require(set(calls.values())==entrypoints,'unobserved inline grant')
    return authorities(incoming,roots,code,owner,calls)


def audit(image):
    data=image.read_bytes()
    _,functions,text,_=symbols(data)
    names=subprocess.check_output(['nm','-nSC',image],text=True).splitlines()
    panic={int(row.split()[0],16) for row in names if re.search(
        r' core::(panicking::(panic|assert_failed)|option::unwrap_failed|result::unwrap_failed)',row)}
    owner=functions['prism_affinity'][0]
    result={'firmware':sha256(data).hexdigest(),'affinity':owner,'regions':{}}
    helpers={}
    for row in names:
        if re.search(r' <\w+::platform::Partition>::(join|patch|first|acquire|retire)$',row):
            addr=int(row.split()[0],16)
            require(addr not in helpers,'aliased helper')
            helpers[addr]=row.split()
    result['helpers']={}
    with decode() as dis:
        pending=[]
        roots={k:v for k,v in helpers.items() if v[-1].split('::')[-1] in ('acquire','retire')}
        # The linker can expose a partition entry or a GlobalAlloc
        # boundary. Resolve the same ownership effects for either ABI.
        external=[r.split() for r in names if '::GlobalAlloc>::' in r]
        require(bool(roots) != bool(external),'missing or mixed heap ABI')
        entries=list(roots.values()) if roots else external
        acquire,retire=('acquire','retire') if roots else ('alloc','dealloc')
        methods=[v[-1].split('::')[-1] for v in entries]
        require(sorted(methods) in ([acquire],[acquire,retire]),'ambiguous heap role')
        if retire not in methods:
            require(not any(re.search(r'::(retire|dealloc|__rust_dealloc|__rust_realloc)\b',r)
                            for r in names),'unverified release')
        if roots:
            result['inline']=inlined_guards(data,text,names,dis,owner,helpers,set(roots))
        pending=list(zip(methods,entries,strict=True))
        while pending:
            op,row=pending.pop()
            start,size=int(row[0],16),int(row[1],16)
            output=result['helpers' if start in helpers and start not in roots else 'regions']
            if op in output:
                require(output[op]['address']==start,'ambiguous entry')
                continue
            at=text[4]+start-text[3]
            body=data[at:at+size]
            code={start+4*i:line.replace(',',' ').split() for i,line in enumerate(dis(body,start))}
            def check(ops):
                return guard(ops,start,owner,panic,op=='dealloc',helpers)
            guards,writes,calls=check(code)
            for addr in guards|calls.keys():
                mutations=([['nop'],['str','x1','[x0]']] if addr in guards else
                           [['br','x0'],['bl','#1']])
                for change in mutations:
                    try:
                        check({**code,addr:change})
                    except ValueError:
                        continue
                    raise ValueError(('unguarded heap operation',op,addr,code[addr],change))
            frame=frame_bytes(code,start,panic,helpers)
            try:
                frame_bytes({**code,start:['nop']},start,panic,helpers)
            except ValueError:
                pass
            else:
                raise ValueError('omitted stack reservation')
            output[op]=dict(address=start,bytes=size,frameBytes=frame,digest=sha256(body).hexdigest(),
                            guards=sorted(guards),stores=sorted(writes),calls=sorted(calls.items()))
            for addr in set(calls.values()):
                target=helpers[addr]
                pending.append((target[-1].split('::')[-1],target))
    require(set(result['helpers'])=={'join','first','patch'},'unresolved index')
    require(data[4]==2,'requires ELF64')
    result['stack']=stack_bound(result,64,placement(data)[1])
    return result

def occupancy(trace,unit,page,indexed):
    """Conserve byte units across each request and its publication barrier."""
    first,end=map(int,re.search(r'^BOOT .* heap (\d+) limit (\d+)$',trace,re.M).groups())
    base=(first+unit-1)//unit*unit
    require(end>=base and page>0,'invalid address domain')
    settled=int(re.search(r'^DONE requests (\d+) state Cold$',trace,re.M)[1])
    pattern=(r'^PARTITION live_occupied_peakLive_peakOccupied_peakExtent_grants_visits_refused (\[.+\])\n'
             r'OWNERSHIP heap_pages_returned (\d+) capacity_before (\d+) capacity_after (\d+)$')
    rows=re.findall(pattern,trace,re.M)
    require(len(rows)==settled==trace.count('PARTITION '),'missing interval settlement')
    prior=None
    for values,*pages in rows:
        data=json.loads(values)
        require(all(type(v)==int and v>=0 for v in data),'invalid quantity')
        live,used,maxlive,maxused,span,grants,visits,failures=data
        require(live<=used<=maxused<=span<=end-base and live<=maxlive<=maxused,
                'inconsistent allocation highs')
        require(all(v%unit==0 for v in (used,maxused,span)),'unrepresentable record')
        # A grant from an empty index can inspect zero stored records.
        require((indexed or visits>=grants) and grants>0 and failures==0,'unsettled interval request')
        if prior:
            require(all(a<=b for a,b in zip(prior[2:],data[2:],strict=True)),'decreasing totals')
        returned,before,after=map(int,pages)
        require(before+returned<=after and base+used+after*page<=end,
                'publication overlaps outstanding demand')
        prior=data
    return len(rows)

def replay(folder,board,decoder):
    x=board['facets']['desiredState']['execution']['extents']
    bits=decoder['facets']['desiredState']['execution']['continuation']['wordBits']
    if 'index' in x:
        linked=json.loads((folder/'partition.json').read_bytes())
        processor=json.loads((folder/'processor.json').read_bytes())
        require(linked['firmware']==processor['firmware'],'unbound stack proof')
        capacity=processor['stack']
        bound=stack_bound(linked,bits,capacity)
        require(bound==linked['stack'],'changed recursive frame cost')
        cycle=deepcopy(linked)
        transfer=cycle['helpers']['join']
        transfer['calls'].append([transfer['address'],cycle['helpers']['patch']['address']])
        for case,room in [(linked,bound['allocatorBytes']-1),(cycle,capacity)]:
            try:
                stack_bound(case,bits,room)
            except ValueError:
                continue
            raise ValueError('unranked or unaffordable recursion accepted')
        images=json.loads((folder/'program-images.json').read_bytes())
        detached=json.loads((folder/'registers.json').read_bytes())['images']
        for image in [*images.values(),*detached.values()]:
            evidence=image['ownership']
            record=evidence['stack']
            require(evidence['firmware']==image['sha256'] and
                    len(bytes.fromhex(evidence['proof']))==sha256().digest_size and
                    record['wordBits']==bits and
                    0<record['allocatorBytes']<=record['capacity']==image['stack'],
                    'unbound diskless allocator')
        print('Checked allocator receipts across',len(images)+len(detached),'diskless images')
        print('Verified allocator bound',bound['allocatorBytes'],'under',capacity,'stack bytes')
    unit=len(x['record'])*(bits//8)
    page=json.loads((folder/'footprint.json').read_bytes())['pageBytes']
    total=0
    cases = ['save','resume','board','pressure','candidate','reverse/candidate','stream/candidate']
    # Compare settlements in either launch order. Only apply this contract
    # to a control with the same admitted platform and heap representation.
    result = json.loads((folder/'result.json').read_bytes())
    if 'stream-reverse' in result:
        cases.append('stream-reverse/candidate')
    for case in list(cases):
        if case.endswith('candidate'):
            previous = case.removesuffix('candidate') + 'previous'
            control = (folder/(previous+'.log')).read_text()
            if re.findall(r'^PLATFORM (\S+)$', control, re.M) == [board['modelKappa']]:
                cases.append(previous)
    for case in cases:
        trace=(folder/(case+'.log')).read_text()
        total+=occupancy(trace,unit,page,'index' in x)
    for bad in (trace.replace('PARTITION ','OMITTED '),
                re.sub(r'capacity_after \d+', 'capacity_after '+str(1<<bits), trace),
                re.sub(r'\[\d+, ', '['+str(1<<bits)+', ',trace)):
        try:
            occupancy(bad,unit,page,'index' in x)
        except ValueError:
            continue
        raise ValueError('altered occupancy accepted')
    print('Verified',total,'heap settlements against physical limits and charged bytes')

if __name__=='__main__':
    print(json.dumps(audit(Path('image/kernel.elf')),indent=2))
