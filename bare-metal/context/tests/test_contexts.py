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
            required=dict.fromkeys(roots,True)
            verified=dict.fromkeys(grants,True)
            laws=Families(lambda k,v,c:required.__setitem__((k,v),c),
                          lambda k,v,c:verified.__setitem__((k,v),c))
            # Declare the consumer first. Only its producer discloses
            # further premises during specialization.
            for key,parents in reversed(list(zip(keys,edges))):
                k,v=key
                laws.instance(k,v,v,'law',(v,parents),(parents or ()) if key==target else (),
                              under=tuple(sorted(context[key])))
            def rule(env):
                v,parents=env
                if parents is None:
                    return OPEN
                return Conditional(v,parents) if v==source[1] and parents else v
            laws.resolve({'claim':lambda _:rule},required,verified)
            require(set(verified)==facts|set(grants),'authority leaked or legitimate reuse lost')
            for k in facts:
                expected=dict(assuming=tuple(sorted(context[k])),consequence=k[1]) if context[k] else k[1]
                require(verified[k]==expected,'changed proof context')
            count+=1
    print('Matched independent scope and cycle oracle on',count,'cases')


if __name__=='__main__':
    check()
