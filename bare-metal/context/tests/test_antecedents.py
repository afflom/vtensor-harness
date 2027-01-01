"""Exercise cycles, coincident dependencies and late evidence without an ELF."""
from itertools import product
from antecedents import frontier, impact, supports, require
from families import Families, OPEN


def placement_oracle():
    """All three-entry invocation graphs, all subsets of open sites."""
    from control import WORD
    from demand import placement_dependencies
    from antecedents import audit_placements
    from collections import deque
    nodes=range(3)
    def region(i,children):
        return dict(start=2*i*WORD,words=2,placement=dict(unresolved=False),
                    continuity=dict(outgoing=[[0,'b',2*j*WORD,[]] for j in children]))
    cases=0
    for bits in product((False,True),repeat=len(nodes)**2):
        graph={i:[j for j in nodes if bits[len(nodes)*i+j]] for i in nodes}
        images={'first':dict(regions=[region(i,graph[i]) for i in nodes]),
                'other':dict(regions=[region(0,[])])}
        for mask in product((False,True),repeat=len(nodes)):
            gaps={('relative return',('first',(2*i+1)*WORD)) for i in nodes if mask[i]}
            gaps.update({('other law',('other',0)),('outside',('first',len(nodes)*2*WORD)),
                         ('entry','first')})
            index=placement_dependencies(images,gaps)
            audit_placements(images,gaps,index)
            for (image,start),row in index:
                if image=='other':
                    require(row=={'other law':0},'cross-image grant')
                    continue
                queue=deque([(start//(2*WORD),0)])
                seen=set()
                expected={}
                while queue:
                    node,n=queue.popleft()
                    if node in seen:
                        continue
                    seen.add(node)
                    if mask[node]:
                        expected['relative return']=n
                        break
                    queue.extend((child,n+1) for child in graph[node])
                require(row==expected,'wrong proof distance')
            cases+=1
    def rejects(index):
        try:
            audit_placements(images,gaps,index)
        except ValueError:
            return
        raise ValueError('unwitnessed placement admitted')
    rejects(index[:-1])
    rejects(index+[index[-1]])
    for changed in [{},{'relative return':False},{'relative return':1},{'foreign':0}]:
        rejects([[index[0][0],changed],*index[1:]])
    print('Matched independent forward traversal on',cases,'placement graphs')


def check():
    placement_oracle()
    # All directed relations among three distinct claims. Each row can
    # also be an unavailable premise instead of an available proof rule.
    keys = [('A',0),('A',1),('B',0)]
    graph = {key:None for key in keys}
    subsets = [set(k for k,take in zip(keys,mask) if take)
               for mask in product((False,True),repeat=len(keys))]
    count = 0
    required,proved={},{}
    laws=Families(lambda k,c,v:required.__setitem__((k,c),v),
                  lambda k,c,v:proved.__setitem__((k,c),v))
    cases=[]
    for rows in product([None]+subsets, repeat=len(keys)):
        graph.update(zip(keys,rows))
        # Independent synchronous rounds from no prior evidence.
        expected = set()
        while True:
            fresh = {k for k,ps in graph.items() if ps is not None and ps<=expected}
            if fresh == expected:
                break
            expected = fresh
        # Disjoint coordinates permit one compilation of every graph.
        case=len(cases)
        cases.append((dict(graph),expected))
        for (kind,c),ps in graph.items():
            edges=() if ps is None else [(k,(case,v)) for k,v in sorted(ps)]
            laws.instance(kind,(case,c),c,'shared',(c,ps is not None),edges)
    def rule(_):
        return lambda env:env[0] if env[1] else OPEN
    _, all_joins = laws.resolve({k:rule for k,_ in keys},required,proved)
    for case,(graph,expected) in enumerate(cases):
        observed={(k,c) for k,c in keys if (k,(case,c)) in proved}
        require(observed==expected,'rule order changed discharge')
        joins={}
        for k,c in keys:
            key=k,(case,c)
            if key in all_joins:
                require(all(n==case for _,(n,_) in all_joins[key]),'foreign premise')
                joins[k,c]=[(label,v) for label,(_,v) in all_joins[key]]
        left = set(keys)-expected
        blocked = {k:set(ps)-expected for k,ps in joins.items() if k in left}
        _,cycles = frontier(left,blocked)
        reachable = {k for k in left if graph[k] is None}
        while True:
            fresh = reachable | {k for k,ps in blocked.items() if ps<=reachable}
            if fresh == reachable:
                break
            reachable = fresh
        require(cycles==left-reachable, 'cycle mistaken for a usable proof')
        exact,_=supports(left,blocked)
        for subset in subsets:
            live=subset&(left-blocked.keys())
            observed=set(live)
            for _ in range(len(blocked)):
                observed.update(k for k,ps in blocked.items() if ps<=observed)
            require(observed-live=={k for k,uses in exact.items() if uses<=live},
                    'inexact conditional consequences')
        list(impact(left,blocked))
        count += 1
    print('Matched independent fixed point and cycle oracle on',count,'proof graphs')


if __name__ == '__main__':
    check()
