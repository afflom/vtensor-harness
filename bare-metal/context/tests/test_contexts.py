"""Independent finite case analysis of the hypothesis discharge rule."""
from itertools import product
from families import Families, Conditional, OPEN, require


def subsets(items):
    return [tuple(x for x,use in zip(items,bits) if use)
            for bits in product((False,True),repeat=len(items))]


def check():
    # One fact and one consumer. Each hypothesis can belong to either,
    # both or neither. Exercise absence, overlap and distinct roots.
    roots=(('authority','entry'),('authority','memory'))
    contexts=subsets(roots)
    source=('claim','source')
    target=('claim','use')
    keys=(source,target)
    count=0
    required,verified,expected={},{},{}
    laws=Families(lambda k,v,c:required.__setitem__((k,v),c),
                  lambda k,v,c:verified.__setitem__((k,v),c))
    for local,remote,grants in product(contexts,repeat=3):
        context={source:set(local),target:set(remote)}
        for edges in product([None]+subsets(keys),repeat=len(keys)):
            # Synchronous oracle: apply a rule only when every cited
            # implication holds and its premises are in scope or supplied.
            facts=set()
            while True:
                ready={k for k,parents in zip(keys,edges) if parents is not None and
                       all(p in facts and context[p]<=context[k]|set(grants) for p in parents)}
                if facts==ready:
                    break
                facts=ready
            def bind(key):
                return key[0],(count,key[1])
            for root in roots:
                required[bind(root)]=True
            for root in grants:
                verified[bind(root)]=expected[bind(root)]=True
            for key,parents in reversed(list(zip(keys,edges))):
                local_key=bind(key)
                assumptions=tuple(map(bind,sorted(context[key])))
                deps=None if parents is None else tuple(map(bind,parents))
                laws.instance(*local_key,key[1],'law',(key[1],deps),
                              (deps or ()) if key==target else (),under=assumptions)
                if key in facts:
                    expected[local_key]=(dict(assuming=assumptions,consequence=key[1])
                                         if assumptions else key[1])
            count+=1
    def rule(env):
        v,parents=env
        if parents is None:
            return OPEN
        return Conditional(v,parents) if v==source[1] and parents else v
    laws.resolve({'claim':lambda _:rule},required,verified)
    require(verified==expected,'authority leaked, changed context or lost legitimate reuse')
    print('Matched independent scope and cycle oracle on',count,'cases')


if __name__=='__main__':
    check()
