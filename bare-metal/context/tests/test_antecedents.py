"""Exercise cycles, coincident dependencies and late evidence without an ELF."""
from itertools import product
from antecedents import frontier, require
from families import Families, OPEN


def check():
    # All directed relations among three distinct claims. Each row can
    # also be an unavailable premise instead of an available proof rule.
    keys = [('A',0),('A',1),('B',0)]
    graph = {key:None for key in keys}
    subsets = [set(k for k,take in zip(keys,mask) if take)
               for mask in product((False,True),repeat=len(keys))]
    count = 0
    for rows in product([None]+subsets, repeat=len(keys)):
        graph.update(zip(keys,rows))
        # Independent synchronous rounds from no prior evidence.
        expected = set()
        while True:
            fresh = {k for k,ps in graph.items() if ps is not None and ps<=expected}
            if fresh == expected:
                break
            expected = fresh
        required, proved = {}, {}
        laws = Families(lambda k,c,v:required.__setitem__((k,c),v),
                        lambda k,c,v:proved.__setitem__((k,c),v))
        for (kind,c),ps in graph.items():
            laws.instance(kind,c,c,'shared',(c,ps is not None),ps or ())
        def rule(_):
            return lambda env:env[0] if env[1] else OPEN
        _, joins = laws.resolve({k:rule for k,_ in keys},required,proved)
        require(set(proved)==expected, 'rule order changed discharge')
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
        count += 1
    print('Matched independent fixed point and cycle oracle on',count,'proof graphs')


if __name__ == '__main__':
    check()
