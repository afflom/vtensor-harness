"""Compositional byte effects of an ordinary activation.

A claim about a returned frame requires evidence for every transitive
producer. The summaries below are relative to entry, never physical grants.
"""
from collections import Counter, defaultdict, deque

from control import WORD
from demand import geometry
from families import OPEN, Conditional, require


def coordinates(region, width):
    """Exact, ordered micro-operation domain, including unreachable text."""
    proof=region['continuity']
    previous=(-1,-1)
    counts=Counter()
    calls={}
    memory={}
    sign=1<<(8*width-1)
    for i,m,op,size,offset in proof['footprint']:
        require(type(i)==type(m)==int and 0<=i<region['words'] and m>=0 and previous<(i,m),
                'misplaced or duplicate physical effect')
        previous=i,m
        if offset is not None:
            require(str(int(offset))==offset and -sign<=int(offset)<sign,'invalid frame coordinate')
            offset=int(offset)
        if op in ('LOAD','STORE'):
            require(type(size)==int and 0<size<=2*sign,'invalid access width')
            counts[op]+=1
            counts[op+' bytes']+=size
            memory[i,m]=(op,size,offset)
        elif op=='CALLOTHER':
            require(size is None and offset is None,'fabricated external extent')
            counts['external']+=1
        else:
            require(op in ('CALL','CALLIND') and size is None and i not in calls,
                    'unknown or duplicate call effect')
            calls[i]=(op,offset)
    require(list(calls)==proof['calls'],'missing frame edge')
    uses=region['effects']['uses']
    for key in ('LOAD','STORE','LOAD bytes','STORE bytes','external'):
        require(counts[key]==uses.get(key,0),'incomplete memory projection')
    for i,kind,*args in proof['conditions']:
        if kind=='callee':
            _,frame=calls[i]
            require(frame is None or frame==args[0],'different frame at invocation')
        if kind in ('save','alias','reload'):
            offset,size,micro,*tail=args
            op,n,actual=memory.get((i,micro),(None,None,None))
            require(op==('LOAD' if kind=='reload' else 'STORE') and
                    n==(tail[0] if kind=='alias' else size),'missing access premise')
            if kind!='alias':
                require(actual is None or actual==offset,'conflicting memory coordinate')
    return memory,calls


def placed(frame,slot,delta):
    # The unconditional projection must establish every stated displacement.
    # Even an empty write set cannot justify a conditional SP or turn it
    # into the coordinate of a new exclusion. Only a purely relative call
    # may omit placement entirely.
    return delta==frame and (delta is not None or not slot)


def overlap(a,n,b,m,modulus):
    """Two nonempty ranges on the machine address ring."""
    return (a-b)%modulus<m or (b-a)%modulus<n


def combine(intervals,modulus):
    """Union in entry coordinates. A span crossing zero owns both pieces."""
    pieces=[]
    for base,n in intervals:
        require(0<n<=modulus,'invalid byte interval')
        start=base%modulus
        stop=start+n
        pieces.append((start,min(modulus,stop)))
        if stop>modulus:
            pieces.append((0,stop-modulus))
    result=[]
    for start,stop in sorted(pieces):
        if result and start<=result[-1][1]:
            result[-1][1]=max(result[-1][1],stop)
        else:
            result.append([start,stop])
    return tuple((lo,hi-lo) for lo,hi in result)


class Frames:
    """Fold each direct callee once. No expansion by call history or depth."""
    def __init__(self,program,regions,transfers,width):
        self.program=program
        self.modulus=1<<(width*8)
        self.transfers=transfers
        self.effects={}
        self.offsets={}
        self.guards=defaultdict(list)
        self.pending={}
        self.sites=Counter()
        self.origins={r['start']:r['code'] for r in regions}
        self.unknown={}
        dependencies={}
        dependents=defaultdict(set)
        ready=deque()
        for r in regions:
            start=r['start']
            owner=program,start
            rows=r['continuity']
            memory,calls=coordinates(r,width)
            children=[]
            obligations={('physical ownership',owner)}
            if memory or r['accesses']:
                obligations.add(('memory authority',owner))
            if calls:
                obligations.add(('call continuation',owner))
            for i,(kind,offset) in calls.items():
                site=start+WORD*i
                op,target=transfers[site]
                require((op,kind) in (('bl','CALL'),('blr','CALLIND')),'wrong invocation')
                self.offsets[site]=offset
                children.append((target,offset))
            # Direct paths leaving this entry without a call need a tail
            # transfer proof. No assumption about a trap or unknown userop.
            stop=start+WORD*r['words']
            escapes=any(op not in ('ret','bl') and (dst is None or not start<=dst<stop)
                        for site in range(start,stop,WORD) if site in transfers
                        for op,dst in [transfers[site]])
            # A return elsewhere in a region cannot justify dropping an
            # outgoing edge at its end. Terminal calls require a separate
            # proof of non-resumption and are not ordinary exits here.
            end=transfers.get(stop-WORD)
            if not end or end[0] not in ('ret','b'):
                continue
            # Every admitted external leaf also needs its precise system
            # premise below. One opaque site excludes the entire summary.
            opaque=[(i,m) for i,m,kind,_,_ in rows['footprint'] if kind=='CALLOTHER']!=[
                (i,m) for i,m,*_ in r['retirements']]
            if escapes or opaque or not rows['returns']:
                continue
            for i,_,_ in r['system']:
                obligations.add(('exception or system effect',(program,start+WORD*i)))
            for i,*_ in rows['returns']:
                obligations.add(('return target',(program,start+WORD*i)))
            plan=r['demand']
            stores=geometry(plan['spans'],'STORE')
            self.unknown[start]=[(start+i*WORD,m,n) for (i,m),(op,n,at) in memory.items()
                                 if op=='STORE' and at is None]
            waiting={dst for dst,_ in children}
            dependencies[start]=(waiting,children,stores,obligations)
            if not waiting:
                ready.append(start)
            for dst in waiting:
                dependents[dst].add(start)
        while ready:
            pc=ready.popleft()
            _,children,stores,premises=dependencies[pc]
            dynamic=bool(self.unknown[pc])
            for dst,delta in children:
                dynamic |= self.pending[dst]
                writes,needs=self.effects[dst]
                if writes and delta is None:
                    break
                stores.extend((at+delta,n) for at,n in writes)
                premises.update(needs)
            else:
                self.pending[pc]=dynamic
                self.effects[pc]=combine(stores,self.modulus),frozenset(premises)
                for parent in dependents[pc]:
                    waiting=dependencies[parent][0]
                    waiting.remove(pc)
                    if not waiting:
                        ready.append(parent)

    def guard(self,owner,uses):
        for pc,kind,*args in uses:
            if kind=='alias':
                self.guards[owner[1]].append(('local',pc,*args))

    def require_guards(self,need,binding):
        # Initial mapping and permission to write never establish exclusive
        # ownership. A witness must cover the protected span for the entire
        # live interval, at the actual invocation, including nested effects.
        for start,uses in self.guards.items():
            require(len(uses)==len(set(uses)),'repeated write exclusion')
            need('live write exclusion',(self.program,start),
                 [binding,self.origins[start],sorted(uses)])

    def resolve(self,owner,claim,laws,frontier):
        """Bind each demanded slot to the exact call and translated writes."""
        premises={('call continuation',owner),('physical ownership',owner),
                  ('entry and exception authority',self.program),*frontier}
        # Even a write-free target cannot establish that the caller owns
        # an injective RAM mapping for the lifetime of the saved bytes.
        if any(len(use)>3 for use in claim[2]):
            premises.add(('memory authority',owner))
        resolved=[]
        for pc,kind,frame,*slot in claim[2]:
            op,target=self.transfers[pc]
            require(kind=='callee' and op in ('bl','blr'),'foreign call premise')
            summary=self.effects.get(target)
            if summary is None:
                if slot:
                    self.sites['unresolved target or effects']+=1
                resolved.append(None)
                continue
            writes,children=summary
            premises.update(children)
            delta=self.offsets[pc]
            if not placed(frame,slot,delta):
                if slot:
                    self.sites['unresolved placement']+=1
                resolved.append(None)
                continue
            if slot:
                if any(overlap(*slot,delta+at,n,self.modulus) for at,n in writes):
                    self.sites['possible overlap']+=1
                elif self.pending[target]:
                    # Unresolved effects stay explicit. The dynamic obligation
                    # is quantified over the complete nested invocation.
                    self.sites['requires exclusion']+=1
                    self.guards[target].append(('invoke',owner[1],pc,frame,*slot))
                else:
                    self.sites['disjoint writes' if writes else 'no writes']+=1
            resolved.append((target,delta,writes,self.pending[target]))
        laws.instance('callee frame',owner,claim,self.modulus,[self.program,claim,resolved],sorted(premises))


def callee_family(modulus):
    """Ordinary return plus disjoint translated writes preserves caller state."""
    def apply(env):
        program,claim,bindings=env
        guards=set()
        for (_,_,frame,*slot),binding in zip(claim[2],bindings,strict=True):
            if binding is None:
                return OPEN
            target,delta,writes,dynamic=binding
            if not placed(frame,slot,delta):
                return OPEN
            if slot and dynamic:
                guards.add(('live write exclusion',(program,target)))
            if slot and any(overlap(*slot,delta+at,n,modulus) for at,n in writes):
                return OPEN
        return Conditional(claim,tuple(sorted(guards))) if guards else claim
    return apply
