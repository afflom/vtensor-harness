"""Independent linked owner and interval accounting checks.

The owner check treats the AArch64 ABI, stack and panic targets as trusted.
The graph must reach the affinity proof before any non-stack store. On the
foreign edge, no non-stack store or normal successful grant is admissible.
"""
import json
import re
import subprocess
from pathlib import Path
from hashlib import sha256
from instructions import decode
from processor import symbols
from dma import branch

def require(ok,reason):
    if not ok:
        raise ValueError(reason)

def guard(code,entry,owner,panics,release):
    pending=[(entry,'unbound')]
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
            elif op in ('adrp','add','mov','adr','nop'):
                if inst[1:2]==['x0'] and not release:
                    require(inst==['mov','x0','xzr'] and state=='foreign','non-null outcome')
                    guards.add(pc)
                    state='null'
                require(inst[1:2]!=['w0'],'aliased foreign result')
            else:
                raise ValueError('unverified foreign instruction')
        elif op=='b':
            pending.append((branch(pc,inst),state))
            continue
        elif op.startswith('b.') or op in ('cbz','cbnz','tbz','tbnz'):
            pending.append((branch(pc,inst),state))
        elif op.startswith('st') and not any(a.startswith('[sp') for a in inst):
            effects.add(pc)
        pending.append((pc+4,state))
    require(effects and terminals=={'primary','foreign' if release else 'null'},'missing owner outcome')
    return guards,effects

def audit(image):
    data=image.read_bytes()
    _,functions,text,_=symbols(data)
    names=subprocess.check_output(['nm','-nSC',image],text=True).splitlines()
    panic={int(row.split()[0],16) for row in names if re.search(
        r' core::(panicking::(panic|assert_failed)|option::unwrap_failed|result::unwrap_failed)',row)}
    owner=functions['prism_affinity'][0]
    result={'firmware':sha256(data).hexdigest(),'affinity':owner,'regions':{}}
    with decode() as dis:
        for op in ('alloc','dealloc'):
            row,=(r.split() for r in names if r.endswith('::GlobalAlloc>::'+op))
            start,size=int(row[0],16),int(row[1],16)
            at=text[4]+start-text[3]
            body=data[at:at+size]
            code={start+4*i:line.replace(',',' ').split() for i,line in enumerate(dis(body,start))}
            def check(ops):
                return guard(ops,start,owner,panic,op=='dealloc')
            guards,writes=check(code)
            for addr in guards:
                for change in (['nop'],['str','x1','[x0]']):
                    try:
                        check({**code,addr:change})
                    except ValueError:
                        continue
                    raise ValueError(('unguarded heap operation',op,addr,code[addr],change))
            result['regions'][op]=dict(address=start,bytes=size,digest=sha256(body).hexdigest(),
                                       guards=sorted(guards),stores=sorted(writes))
    return result

def occupancy(trace,unit,page):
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
        require(visits>=grants>0 and failures==0,'unsettled interval request')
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
    unit=len(x['record'])*(bits//8)
    page=json.loads((folder/'footprint.json').read_bytes())['pageBytes']
    total=0
    for case in ['save','resume','board','pressure','candidate','reverse/candidate','stream/candidate']:
        trace=(folder/(case+'.log')).read_text()
        total+=occupancy(trace,unit,page)
    for bad in (trace.replace('PARTITION ','OMITTED '),
                re.sub(r'capacity_after \d+', 'capacity_after '+str(1<<bits), trace),
                re.sub(r'\[\d+, ', '['+str(1<<bits)+', ',trace)):
        try:
            occupancy(bad,unit,page)
        except ValueError:
            continue
        raise ValueError('altered occupancy accepted')
    print('Verified',total,'heap settlements against physical limits and charged bytes')

if __name__=='__main__':
    print(json.dumps(audit(Path('image/kernel.elf')),indent=2))
