"""Check the admitted integer reductions once per term in an isolated Lean kernel."""
from hashlib import sha256
from pathlib import Path
import json,re,subprocess
from proof_kernel import check_kernel
from families import Families, bounds_family, require

HERE=Path(__file__).resolve().parent

def reify(form,graph,bounds):
    """Bind the generated Lean term back to the independently verified axes."""
    free=form['free']
    names=free if isinstance(free,list) else [free]
    axes={name:i for i,name in enumerate(names)}
    require(len(axes)==len(names),'duplicate free axis')
    used=set(axes)
    active=set(axes)
    seen=set()
    def bind(expr):
        op,name,*args=expr
        if op=='read':
            require(name in bounds and name not in seen,'missing or duplicate numerical input')
            seen.add(name)
            for var,axis in zip(args,graph['incidence'][name],strict=True):
                require(var in active,'out of scope numerical index')
                require(axes.setdefault(var,axis)==axis,'different numerical index')
        elif op=='mul':
            right,=args
            bind(name)
            bind(right)
        else:
            require(op=='sum' and len(args)==1 and name not in used,'unverified or shadowed reduction')
            used.add(name)
            active.add(name)
            bind(args[0])
            active.remove(name)
            require(name in axes,'unbound reduction')
    bind(form['value'])
    require(seen==set(bounds)==set(graph['incidence']) and
            sorted(axes.values())==list(range(len(graph['shape']))),'unbound numerical domain')
    def term(expr):
        op,v,*rest=expr
        if op=='read':
            return f'(.input {bounds[v]})'
        if op=='mul':
            return f'(.product {term(v)} {term(rest[0])})'
        return f"(.reduce {graph['shape'][axes[v]]} {term(rest[0])})"
    op,axis,operand=form['value']
    require(op=='sum','non-reduction')
    return term(form['value']),term(operand),graph['shape'][axes[axis]]


def check(directory):
    from integer import model, gain_bound, precision
    decoder=model(HERE.parent/'system/decoder.json')
    carriers=json.loads((directory/'carriers.json').read_bytes())
    plans=precision(decoder,carriers)
    projection=model(HERE.parent/'system/console.json')['projection']
    names={str(projection['domain']['wire'][wire]):name for wire,name in projection['binding'].items()}
    integer=decoder['integer']
    magnitude=1<<(int(integer['realization']['operand'][1:])-1)
    generated=json.loads(subprocess.check_output(
        ['node',HERE/'magnitude.mjs',directory.resolve(),'--certificate'],cwd=HERE.parent))
    uses,bindings,inverse={},{},{}
    for row in generated['uses']:
        tag=row['tag']
        require(tag in carriers and tag not in uses,'duplicate or foreign reduction')
        plan=plans[tag]
        bounds=dict(activation=magnitude,weight=magnitude)
        name=names[tag]
        representations=decoder['representations']
        if name in representations['grids']:
            record=representations['grids'][name]
            bounds['gain']=gain_bound(record)
            basis='signedGrid' if record['orientation']['expansion']=='identity' else 'parityGrid'
        else:
            record=representations['vectors'][name]
            require('planes' not in record,'packed vector with no integer law')
            basis='pair'
        form=integer['equations'][integer['bindings'][basis]]
        term,inner,count=reify(form,plan['graph'],bounds)
        require(re.fullmatch('[a-f0-9]+',row['id']) and
                row['maximum']==plan['graph']['maximum'] and
                row['count']==str(count) and
                'i'+row['width']==plan['result'],'wrong integer carrier')
        law=term,inner,plan['result'],count,int(plan['graph']['maximum'])
        require(bindings.setdefault(row['id'],law)==law and inverse.setdefault(law,row['id'])==row['id'],
                'inconsistent numerical sharing')
        uses[tag]=row
    require(uses and uses.keys()==carriers.keys(),'unproved arithmetic domain')
    terms=list(dict.fromkeys(row['id'] for row in uses.values()))
    prelude=(HERE/'Families.lean').read_text()
    module=(HERE/'Magnitude.lean').read_text()
    require(module.startswith('import Families\n'),'unexpected mathematical imports')
    # Only render checked integers, indices and reconstructed constructors.
    # The generator response is compared as data, never run as Lean code.
    template=(HERE/'reduction.lean.in').read_text().rstrip()
    definitions=[]
    for identity,(term,inner,width,count,maximum) in bindings.items():
        values=dict(id=identity,term=term,operand=inner,width=int(width[1:]),count=count,maximum=maximum)
        definitions.append(re.sub(r'@(\w+)@',lambda m:str(values[m[1]]),template))
    body='\n\n'.join(definitions)
    require(body==generated['body'],'different proof instantiation')
    source=[prelude,module.removeprefix('import Families\n'),'open Magnitude',body]
    proofs=['Families.discharge','Families.observations','Families.simulate','Families.stutter','Families.signedPrefix',
            'Magnitude.sound','Magnitude.orderedPrefix']
    for identity in terms:
        term,inner,width,count,maximum=bindings[identity]
        source.append(f'example : term_{identity} = {term} := rfl')
        # Check the types actually consumed. A theorem bearing the expected
        # name and axiom list could still quantify over a weaker predicate.
        source.append(f"""example (xs : List Int) (h : xs.length ≤ {count})
    (ok : ∀ x ∈ xs, admits {inner} x) : (xs.map Int.natAbs).sum ≤ {maximum} :=
  contributions_{identity} xs h ok
example (xs ys : List Int) (h : (xs ++ ys).length ≤ {count})
    (ok : ∀ x ∈ xs ++ ys, admits {inner} x) : xs.sum.natAbs < 2 ^ ({int(width[1:])} - 1) :=
  prefix_{identity} xs ys h ok""")
        for kind in ('bound','exact','contributions','prefix'):
            name=kind+'_'+identity
            source.append('#print axioms '+name)
            proofs.append(name)
    expected=[]
    for name in proofs:
        if name=='Families.discharge' or name.startswith('bound_'):
            expected.append(f"'{name}' does not depend on any axioms")
        else:
            axioms='propext' if name in ('Families.simulate','Families.stutter') else 'propext, Quot.sound'
            expected.append(f"'{name}' depends on axioms: [{axioms}]")
    text='\n'.join(source)+'\n'
    kernel=check_kernel(text,expected)
    return dict(kernel=kernel,source=sha256(text.encode()).hexdigest(),
                terms=terms,uses=uses,theorems=proofs),plans


def resolve(directory):
    """Replay the exact residual coordinates without changing a sealed inventory."""
    from completion import account, difference, digest, insert, load, requirements
    certificate,plans=check(directory)
    inventory=load(directory/'completion.json')
    agenda,dependencies={},[]
    summary,_=account(directory,inventory['programs'],*requirements(),agenda,dependencies)
    require(summary==inventory['summary'],'changed completion premises')
    residual={(kind,key):claim for kind,rows in agenda.items() for key,claim in rows}
    require(digest(sorted(residual.items()))==summary['missing'],'changed proof agenda')
    pending,verified={},{}
    def need(kind,key,claim):
        insert(pending,(kind,key),claim)
    def prove(kind,key,claim):
        insert(verified,(kind,key),claim)
    rules=Families(need,prove)
    edges=dict(dependencies)
    for tag,plan in plans.items():
        bound='absolute contribution bound',tag
        prefix='signed prefix safety',tag
        require(edges[prefix]==[bound] and bound not in edges,'changed prefix dependencies')
        # The Lean statements quantify over admitted lists. Preserve that
        # domain when deriving their applications to actual machine reads.
        machine='machine operand admission',tag
        need(*machine,[certificate['uses'][tag],plan])
        abstract='admitted contribution bound',tag
        need(*abstract,residual[bound])
        prove(*abstract,plan['graph'])
        rules.instance('admitted prefix safety',tag,residual[prefix],plan,plan,[abstract])
        rules.instance(*bound,residual[bound],plan,plan,[abstract,machine])
        rules.instance(*prefix,residual[prefix],plan,plan,[bound,('admitted prefix safety',tag)])
    def contribution(plan):
        check=bounds_family(plan)
        return lambda env:check(env)['graph']
    _,joins=rules.resolve({'admitted prefix safety':bounds_family,
                           'absolute contribution bound':contribution,
                           'signed prefix safety':bounds_family},pending,verified)
    remaining=dict(residual)
    introduced={k:v for k,v in difference(pending,verified).items() if k not in residual}
    for key,claim in introduced.items():
        insert(remaining,key,claim)
    blocked=[[k,[p for p in premises if p not in verified]] for k,premises in joins.items()
             if k not in verified]
    require({k for k,_ in blocked}=={k for k in pending if k in residual} and
            all(ps for _,ps in blocked),'lost machine admission or incomplete arithmetic proof')
    return dict(scope=summary['scope'],baseline=summary['missing'],certificate=certificate,
                established=sorted(verified),introduced=sorted(introduced.items()),blocked=sorted(blocked),
                outstanding=len(remaining),difference=digest(sorted(remaining.items())))


if __name__=='__main__':
    import os,sys
    directory,=sys.argv[1:]
    # Existing compiler checks and their subprocesses print diagnostics.
    # Keep their output off the machine-readable evidence stream.
    with os.fdopen(os.dup(sys.stdout.fileno()),'w') as stream:
        os.dup2(sys.stderr.fileno(),sys.stdout.fileno())
        print(json.dumps(resolve(Path(directory)),sort_keys=True,indent=2),file=stream)
