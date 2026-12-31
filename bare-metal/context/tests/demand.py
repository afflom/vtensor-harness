"""Exact byte demand of a lifted invocation, separate from its permission to run.

Intervals are half-open in unbounded entry coordinates. Wire integers are
decimal strings so neither JavaScript nor a narrow target can round them.
The ordered footprint remains the source of occurrence and lifetime.
"""
from collections import defaultdict, deque

from control import WORD

from families import require


def union(pieces):
    """Least per-mode cover. Holes and different access rights stay distinct."""
    result=[]
    for lo,end in sorted(pieces):
        require(type(lo) is int and type(end) is int and lo<end,'invalid demand')
        if result and lo<=result[-1][1]:
            result[-1][1]=max(result[-1][1],end)
        else:
            result.append([lo,end])
    return result


def project(continuity):
    footprint=continuity['footprint']
    incoming={(i,m):(tuple(port),int(delta)) for i,m,port,delta in continuity['addresses']}
    intervals=defaultdict(list)
    unresolved=[]
    for i,m,kind,n,at in footprint:
        if kind not in ('LOAD','STORE'):
            continue
        if at is not None:
            port,delta=(),int(at)
        elif (i,m) in incoming:
            port,delta=incoming[i,m]
        else:
            unresolved.append([i,m,kind,n])
            continue
        intervals[kind,port].append((delta,delta+n))
    return dict(spans=[[op,list(port),str(lo),str(hi)] for (op,port),parts in sorted(intervals.items())
                       for lo,hi in union(parts)],operands=unresolved)


def verify(memory,accesses,addresses,plan,ports):
    """Independently prove both inclusions by endpoint multiplicity.

    There is no byte enumeration. Positive multiplicity means demanded.
    Check the ordered unresolved ports separately, even if widths coincide.
    """
    require({i for i,m in memory}=={i for i,_ in accesses},
            'unmatched raw and lifted memory sites')
    width=ports[0][2]
    sign=1<<(8*width-1)
    incoming={}
    for i,m,port,delta in addresses:
        require(type(i)==type(m)==int and (i,m) in memory and memory[i,m][2] is None and
                (i,m) not in incoming,'unbound or repeated address')
        require(type(port)==list and len(port)==3 and port[0]=='register' and
                type(port[1])==type(port[2])==int and port[1]>=0 and port[2]==width and
                port not in (ports[0],ports[2]),'invalid entry port')
        require(str(int(delta))==delta and -sign<=int(delta)<sign,'unrepresentable displacement')
        incoming[i,m]=(tuple(port),int(delta))
    require(list(incoming)==sorted(incoming),'reordered address evidence')
    endpoints=defaultdict(lambda:defaultdict(int))
    dynamic=[]
    for (i,m),(op,n,at) in memory.items():
        require(type(n) is int and 0<n<=2*sign,'invalid requested width')
        port,at=incoming.get((i,m),((),at))
        if at is None:
            dynamic.append([i,m,op,n])
        else:
            endpoints[op,port][at]+=1
            endpoints[op,port][at+n]-=1
    spans=[]
    for (op,port),events in sorted(endpoints.items()):
        depth=0
        for x,delta in sorted(events.items()):
            if not depth:
                begin=x
            depth+=delta
            require(depth>=0,'negative byte demand')
            if not depth:
                spans.append([op,list(port),str(begin),str(x)])
        require(not depth,'unterminated byte demand')
    require(plan==dict(spans=spans,operands=dynamic),'changed authority demand')


def cover_family(ports):
    """An occurrence proof of exact support, never an authorization."""
    from authority import coordinates
    def apply(region):
        memory,_=coordinates(region,ports[0][2])
        plan=region['demand']
        verify(memory,region['accesses'],region['continuity']['addresses'],plan,ports)
        return plan
    return apply


def geometry(spans,mode):
    return [(int(lo),int(hi)-int(lo)) for op,port,lo,hi in spans if not port and op==mode]


def placement(bounds,base,limit,modulus):
    """Inclusive origin interval for the affine subproblem, never a grant."""
    require(type(base)==type(limit)==type(modulus)==int and 0<=base<=limit<=modulus
            and modulus>0,'invalid reserve')
    if bounds is None:
        return None
    low,high=bounds
    require(low<=high,'inverted endpoints')
    first,last=max(0,base-low),min(modulus-1,limit-high)
    return (first,last) if first<=last else None


def envelopes(local,edges):
    '''Solve weighted containment on the demanded component DAG in linear work.

    A potential assigns a common origin to each mutually reachable set
    of input bases. Contradictory potentials witness a translating cycle.
    Keep that demand unresolved in every dependent caller. This is a fact
    about walks in the equations, never a claim of executable recursion.
    '''
    incoming=defaultdict(list)
    for src,children in edges.items():
        for dst,delta in children:
            incoming[dst].append((src,delta))

    # Finish order on the reversed graph. Starting at actual endpoints
    # ignores cycles that have no path to any demand.
    seen=set()
    order=[]
    for start in local:
        work=[(start,False)]
        while work:
            node,finished=work.pop()
            if finished:
                order.append(node)
            elif node not in seen:
                seen.add(node)
                work.append((node,True))
                work.extend((parent,False) for parent,_ in incoming[node])

    # On the forward graph, each edge leaving the next component
    # reaches a solved child. Share its extrema across all incoming uses.
    result={}
    for root in reversed(order):
        if root in result:
            continue
        offset={root:0}
        pending=[root]
        unresolved=False
        points=[]
        while pending:
            node=pending.pop()
            at=offset[node]
            if node in local:
                points.extend(at+x for x in local[node])
            for child,delta in edges.get(node,()):
                if child not in seen:
                    continue
                translated=at+delta
                if child in result:
                    if result[child] is None:
                        unresolved=True
                    else:
                        points.extend(translated+x for x in result[child])
                elif child in offset:
                    unresolved |= translated!=offset[child]
                else:
                    offset[child]=translated
                    pending.append(child)
        if unresolved:
            result.update(dict.fromkeys(offset))
        else:
            require(points,'unwitnessed demand component')
            lo,hi=min(points),max(points)
            for node,at in offset.items():
                result[node]=lo-at,hi-at
    return result


def unclassified(region):
    retired={(i,m) for i,m,*_ in region['retirements']}
    return [[i,m] for i,m,op,_,_ in region['continuity']['footprint']
            if op=='CALLOTHER' and (i,m) not in retired]


def constraints(regions,transfers,ports):
    """Lift the base of each demanded operand through its actual incoming edge.

    A region can use a parent's stack via an argument. Key graph vertices
    by (region, input register), without equating distinct register values.
    The caller retains every unknown operand and unresolved destination.
    """
    sp,link,pc=map(tuple,ports)
    def check_port(port):
        require(port[0]=='register' and len(port)==3 and port!=pc and type(port[1])==int
                and port[1]>=0 and port[2]==sp[2],'foreign operand binding')
    entries={r['start'] for r in regions}
    rows={}
    local={}
    edges=defaultdict(list)
    for region in regions:
        origin=region['start']
        end=origin+region['words']*WORD
        report=region['continuity']
        local[origin,sp]=0,0
        for _,port,a,b in region['demand']['spans']:
            key=origin,tuple(port) if port else sp
            a,b=int(a),int(b)
            lo,hi=local.get(key,(a,b))
            local[key]=min(a,lo),max(b,hi)
        actual=report['outgoing']
        expected=[]
        for i in range(region['words']):
            op,dst=transfers.get(origin+i*WORD,(None,None))
            if op in ('bl','blr','br') or (dst is not None and not origin<=dst<end):
                expected.append([i,op,dst])
        if op not in ('br','b','brk','ret') and i not in report['excluded']:
            expected.append([i,'next',end])
        require(expected==[e[:3] for e in actual],'incomplete handoff graph')
        call_sites={i:at for i,m,op,n,at in report['footprint'] if op in ('CALL','CALLIND')}
        for i,op,target,bindings in actual:
            assigned={}
            for port,source,at in bindings:
                key,base=tuple(port),tuple(source)
                check_port(key)
                check_port(base)
                require(key not in assigned and not (key==link and op in ('bl','blr')),
                        'duplicate or overwritten operand')
                delta=int(at)
                require(str(delta)==at and -(1<<(8*sp[2]-1))<=delta<(1<<(8*sp[2]-1)),
                        'invalid handoff displacement')
                assigned[key]=(base,at)
                if target in entries:
                    edges[origin,base].append(((target,key),delta))
            require(list(assigned)==sorted(assigned),'reordered handoff')
            if op in ('bl','blr'):
                base,at=assigned.get(sp,(None,None))
                require((at if base==sp else None)==call_sites[i],'different call placement')
        rows[origin]=dict(local=list(map(str,local[origin,sp])),closure=[],pending=[])
    # The lower and upper endpoints are existential witnesses to demand
    # over walks. They do not grant the intervening bytes to any consumer.
    bounds=envelopes(local,edges)
    verify_finite(local,edges,bounds)
    for (start,port),span in sorted(bounds.items()):
        rows[start]['closure'].append([list(port),None if span is None else list(map(str,span))])
    parents=defaultdict(set)
    missing=set()
    for r in regions:
        start=r['start']
        row=rows[start]
        row['opaque']=unclassified(r)
        report=r['continuity']
        admitted={i for i,_ in report['admitted']}
        row['unresolvedSystem']=[i for i,*_ in r['system'] if i not in admitted]
        row['unresolvedReturns']=[i for i,lr,sp,*_ in report['returns'] if not (lr and sp)]
        if (row['opaque'] or row['unresolvedSystem'] or row['unresolvedReturns'] or
                r['demand']['operands'] or any(b is None for _,b in row['closure'])):
            missing.add(start)
        for index,(_,_,target,bindings) in enumerate(r['continuity']['outgoing']):
            pending=rows[r['start']]['pending']
            if target not in entries:
                pending.append([index,None])
                continue
            parents[target].add(start)
            given={tuple(port) for port,_,_ in bindings}
            for port,_ in rows[target]['closure']:
                if tuple(port) not in given:
                    pending.append([index,port])
        if row['pending']:
            missing.add(start)
    # Local ports retain occurrence coordinates. The reverse closure is
    # an index, never a copy of the entire effect set at every use.
    queue=deque(missing)
    while queue:
        for caller in parents[queue.popleft()]-missing:
            missing.add(caller)
            queue.append(caller)
    for node,row in rows.items():
        row['unresolved']=node in missing
    return rows


def verify_finite(local,edges,bounds):
    """Check the hypotheses of Transfers.tight without replaying relaxation.

    Tight edges alone cannot witness extrema on a cycle. Start only at
    actual endpoint demands, and propagate reachability back to callers.
    No finite placement is certified for an unresolved component.
    """
    finite={p for p,b in bounds.items() if b is not None}
    require(local.keys()<=bounds.keys(),'omitted local demand')
    for side in (0,1):
        tight=defaultdict(set)
        found=set()
        for p in finite:
            at=bounds[p][side]
            def check(value):
                require(at<=value if side==0 else at>=value,'understated physical demand')
                return at==value
            if p in local and check(local[p][side]):
                found.add(p)
            for child,delta in edges.get(p,()):
                if child in bounds:
                    require(child in finite,'unresolved nested demand')
                    if check(delta+bounds[child][side]):
                        tight[child].add(p)
        require(all(p in bounds or all(c not in bounds for c,_ in children)
                    for p,children in edges.items()),'omitted transitive demand')
        queue=deque(found)
        while queue:
            for node in tight[queue.popleft()]-found:
                found.add(node)
                queue.append(node)
        require(found==finite,'unwitnessed placement extremum')


def placement_dependencies(programs,gaps):
    """Join after proof resolution. A known address is not a proven return.

    Restrict the projection to open (program, PC) coordinates in linked
    text. Preserve the original keys in the agenda. Store the distance to
    the nearest occurrence per kind, never a transitive copy of every site.
    """
    from bisect import bisect_right
    starts={p:[r['start'] for r in image['regions']] for p,image in programs.items()}
    parents=defaultdict(set)
    rows={}
    for p,image in programs.items():
        require(starts[p]==sorted(set(starts[p])),'ambiguous placement ownership')
        for r in image['regions']:
            owner=p,r['start']
            rows[owner]={}
            for _,_,target,_ in r['continuity']['outgoing']:
                parents[p,target].add(owner)
    queue=deque()
    for kind,key in gaps:
        if not (isinstance(key,tuple) and len(key)==2 and key[0] in programs and type(key[1]) is int):
            continue
        p,pc=key
        index=bisect_right(starts[p],pc)-1
        if index<0:
            continue
        r=programs[p]['regions'][index]
        delta=pc-r['start']
        if delta>=WORD*r['words']:
            continue
        require(delta%WORD==0,'misaligned proof coordinate')
        owner=p,r['start']
        if kind not in rows[owner]:
            rows[owner][kind]=0
            queue.append((owner,kind))
    while queue:
        owner,kind=queue.popleft()
        for caller in parents[owner]:
            if kind not in rows[caller]:
                rows[caller][kind]=rows[owner][kind]+1
                queue.append((caller,kind))
    return [[list(owner),row] for owner,row in sorted(rows.items())]
