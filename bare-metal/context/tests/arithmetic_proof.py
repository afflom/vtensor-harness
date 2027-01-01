"""Check the admitted integer reductions once per term in an isolated Lean kernel."""
from hashlib import sha256
from pathlib import Path
import json,re,subprocess
from proof_kernel import check_kernel
from families import bounds_family, require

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
    # Pin both directions of admission. An empty or weakened input
    # predicate must not certify a numerical family vacuously.
    interface="""
example (n : Nat) (x : Int) : admits (.input n) x ↔ x.natAbs ≤ n := Iff.rfl
example (a b : Expr) (v : Int) : admits (.product a b) v ↔
    ∃ x y, admits a x ∧ admits b y ∧ v = x * y := Iff.rfl
example (n : Nat) (a : Expr) (v : Int) : admits (.reduce n a) v ↔
    ∃ xs : List Int, xs.length ≤ n ∧ (∀ x ∈ xs, admits a x) ∧ v = xs.sum := Iff.rfl
"""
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
    kernel=check_kernel(text+interface,expected)
    return dict(kernel=kernel,source=sha256(text.encode()).hexdigest(),
                terms=terms,uses=uses,theorems=proofs),plans


def audit_applications(certificate,plans,graph):
    """Independently check the exact theorem interface at each carrier.

    Reconstruct occurrences from the kernel bindings. No root in the image
    inventory can be granted by the numerical kernel. In particular, a
    circular proof cannot replace the independent machine admission.
    """
    keys,rows,plan=(graph[k] for k in ('keys','rows','plan'))
    index={key:i for i,key in enumerate(keys)}
    require(plans.keys()==certificate['uses'].keys(),'changed reduction domain')
    for tag,use in certificate['uses'].items():
        term=use['id']
        require(term in certificate['terms'] and
                all(name+'_'+term in certificate['theorems'] for name in ('contributions','prefix'))
                and use['tag']==tag and use['maximum']==plans[tag]['graph']['maximum']
                and 'i'+use['width']==plans[tag]['result'],'unbound numerical theorem')
        machine,given,safe,bound,prefix=(index[kind,tag] for kind in
            ('machine operand admission','admitted contribution bound','admitted prefix safety',
             'absolute contribution bound','signed prefix safety'))
        require(rows[machine]['deps'] is None and rows[machine]['seed'] is None and
                rows[given]['seed'] and rows[safe]['deps']==[given] and
                rows[bound]['deps']==[given,machine] and rows[prefix]['deps']==[bound,safe],
                'changed numerical application')
        for i in (bound,prefix):
            ref=plan['references'][i]
            require(ref is not None and plan['supports'][ref]==[machine],
                    'lost concrete operand premise')


def resolve(directory,export=None,live=None):
    """Replay the exact residual coordinates without changing a sealed inventory."""
    from completion import account, digest, insert, load, requirements
    certificate,plans=check(directory)
    inventory=load(directory/'completion.json')
    agenda,dependencies={},[]
    summary,_=account(directory,inventory['programs'],*requirements(),agenda,dependencies)
    require(summary==inventory['summary'],'changed completion premises')
    residual={(kind,key):claim for kind,rows in agenda.items() for key,claim in rows}
    require(digest(sorted(residual.items()))==summary['missing'],'changed proof agenda')
    if live is not None:
        current=load(live)
        require(current['scope']==summary['scope'] and current['missing']==summary['missing']
                and digest(current['laws'])==digest(agenda)
                and digest(sorted(current['blocked']))==digest(sorted(dependencies)),
                'different linked proof applications')
    from proof_plan import resolve as compile_proofs
    pending,facts,applications={},{},{}
    edges=dict(dependencies)
    for tag,plan in plans.items():
        bound='absolute contribution bound',tag
        prefix='signed prefix safety',tag
        require(edges[prefix]==[bound] and bound not in edges,'changed prefix dependencies')
        machine='machine operand admission',tag
        abstract='admitted contribution bound',tag
        safe='admitted prefix safety',tag
        checked=bounds_family(plan)(residual[prefix])
        insert(pending,machine,[certificate['uses'][tag],plan])
        insert(pending,abstract,residual[bound])
        insert(facts,abstract,checked['graph'])
        insert(pending,safe,checked)
        insert(pending,bound,checked['graph'])
        insert(pending,prefix,checked)
        insert(applications,safe,[abstract])
        insert(applications,bound,[abstract,machine])
        insert(applications,prefix,[bound,safe])
    verified,remaining,program,graph=compile_proofs(
        summary,residual,dependencies,pending,facts,applications,certificate)
    audit_applications(certificate,plans,graph)
    introduced={k:v for k,v in remaining.items() if k not in residual}
    if export is not None:
        with export.open('x') as f:
            json.dump(graph,f,separators=(',',':'))
    blocked=[[k,[p for p in premises if p not in verified]] for k,premises in applications.items()
             if k not in verified]
    require({k for k,_ in blocked}=={k for k in pending if k in residual} and
            all(ps for _,ps in blocked),'lost machine admission or incomplete arithmetic proof')
    return dict(scope=summary['scope'],baseline=summary['missing'],certificate=certificate,program=program,
                established=sorted(verified),introduced=sorted(introduced.items()),blocked=sorted(blocked),
                outstanding=len(remaining),difference=digest(sorted(remaining.items())))


if __name__=='__main__':
    import os,sys
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument('directory',type=Path)
    parser.add_argument('--export',type=Path,help='write the full ranked proof program and exact support index')
    parser.add_argument('--live',type=Path,help='require identical applications from the linked reconstruction')
    args=parser.parse_args()
    # Existing compiler checks and their subprocesses print diagnostics.
    # Keep their output off the machine-readable evidence stream.
    with os.fdopen(os.dup(sys.stdout.fileno()),'w') as stream:
        os.dup2(sys.stderr.fileno(),sys.stdout.fileno())
        print(json.dumps(resolve(args.directory,args.export,args.live),sort_keys=True,indent=2),file=stream)
