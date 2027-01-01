"""Check a specialized proof program against independently reconstructed applications."""
from collections import Counter
from pathlib import Path
import json
import subprocess

from families import address,require
from proof_kernel import check_kernel

HERE=Path(__file__).resolve().parent


def compile_plan(rows):
    return json.loads(subprocess.check_output(['node',HERE/'proof-plan.mjs'],
                                              input=json.dumps(rows).encode()))


def replay(rows,plan):
    """Check the local equations of Resolution.specialize, including missing ranks."""
    n=len(rows)
    def slot(i):
        return type(i) is int and 0<=i<n
    require(len({r['claim'] for r in rows})==n,'duplicate judgment')
    def label(value):
        return isinstance(value,str) and bool(value)
    for row in rows:
        deps=row['deps']
        require(label(row['claim']) and
                ((deps is None and row['law'] is None and
                  (row['seed'] is None or label(row['seed']))) or
                 (isinstance(deps,list) and all(map(slot,deps)) and
                  label(row['law']) and row['seed'] is None)),'malformed proof row')
    supports=plan['supports']
    refs=plan['references']
    terms=plan['terms']
    require(len(refs)==len(terms)==n,'wrong program extent')
    for s in supports:
        require(all(map(slot,s)) and sorted(set(s))==s,'invalid support')
    require(len(set(map(tuple,supports)))==len(supports),'duplicate support')
    live={}
    used=set()
    for i in plan['order']:
        require(slot(i) and i not in live,'invalid rank')
        ref=refs[i]
        require(type(ref) is int and 0<=ref<len(supports) and terms[i],'unbound application')
        used.add(ref)
        row=rows[i]
        deps=row['deps']
        if deps is None:
            require(row['law'] is None,'unapplied law')
            needed={i} if row['seed'] is None else set()
        else:
            require(row['law'] and row['seed'] is None and
                    all(slot(p) and p in live for p in deps),'invalid or cyclic derivation')
            needed=set().union(*(live[p] for p in deps))
        require(sorted(needed)==supports[ref],'incorrect dependency support')
        live[i]=needed
    require(len(used)==len(supports),'extraneous proof operands')
    for i in set(range(n))-live.keys():
        deps=rows[i]['deps']
        require(refs[i] is None and terms[i] is None and deps is not None and
                all(map(slot,deps)) and any(p not in live for p in deps),'incomplete closure')
    marked={i for i,v in live.items() if not v}
    require(plan['residual']==sorted(set(range(n))-marked) and
            all(map(slot,plan['residual'])),'incorrect proof difference')
    # Reconstruct balanced conjunctions without the typed support compiler.
    # Internal node numbers are arbitrary, equality of ordered pairs is not.
    pairs={}
    arities=[]
    steps=0
    for row in rows:
        level=sorted(set(row['deps'] or ()))
        if len(level)>1 and len(level) not in arities:
            arities.append(len(level))
        while len(level)>1:
            steps+=len(level)//2
            higher=[pairs.setdefault(pair,n+len(pairs)) for pair in zip(level[::2],level[1::2])]
            if len(level)%2:
                higher.append(level[-1])
            level=higher
    require([a for a,_ in plan['shapes']]==arities and steps==plan['steps'] and
            len(pairs)==plan['gates'],'changed conjunction program')
    # Recompute term identity from the original ordered applications, not the
    # (commutative, deduplicated) support gates. The hash primitive is shared.
    subprocess.run(['node',HERE/'check-terms.mjs'],check=True,
                   stderr=subprocess.PIPE,
                   input=json.dumps([rows,terms,plan['program']]).encode())
    return marked


def resolve(summary,residual,dependencies,extensions,facts,applications,certificate):
    # The legacy image constructor supplies a *residual* program. Its discharged
    # premises and hypotheses are bound by the full reconstructed judgment seal.
    scope=address(summary)
    required=dict(residual)
    for k,v in extensions.items():
        require(k not in required or address(required[k])==address(v),'changed conclusion')
        required[k]=v
    joins=dict(dependencies)
    require(len(joins)==len(dependencies) and joins.keys()<=residual.keys() and
            all(ps and all(p in residual for p in ps) for ps in joins.values()),
            'incorrect constructor dependency')
    for k,ps in applications.items():
        original=joins.get(k,[])
        require(k in extensions and ps and list(ps[:len(original)])==list(original) and
                all(p in required for p in ps),'weakened application')
        joins[k]=ps
    require(facts.keys()<=extensions.keys() and not facts.keys()&(joins.keys()|residual.keys()),
            'ambiguous proof')
    keys=sorted(required)
    index={k:i for i,k in enumerate(keys)}
    rows=[]
    for k in keys:
        claim=address([scope,k,required[k]])
        seed=law=deps=None
        if k in facts:
            require(address(facts[k])==address(required[k]),'wrong evidence')
            seed=address([claim,certificate])
        elif k in joins:
            deps=[index[p] for p in joins[k]]
            law=address([scope,k[0],certificate if k in applications else None])
        rows.append(dict(claim=claim,seed=seed,law=law,deps=deps))
    source=(HERE/'ProofClosure.lean').read_text()
    assertion="""
open Resolution
example {A : Type} (l k e : A → Prop) (r : A → A → Prop)
    (rank : A → Nat) (f : A → Prop) (s : A → A → Prop)
    (variables : ∀ x, l x → f x ∧ ∀ z, s x z ↔ z = x)
    (facts : ∀ x, k x → f x ∧ ∀ z, ¬ s x z)
    (closure : ∀ x, e x → (∀ y, r x y → f y) →
      f x ∧ ∀ z, s x z ↔ ∃ y, r x y ∧ s y z)
    (earlier : ∀ x, f x → k x ∨ l x ∨ (e x ∧ ∀ y, r x y → f y ∧ rank y < rank x))
    (grant : A → Prop) :
    ∀ x, (f x ∧ ∀ z, s x z → grant z) ↔
      Derives (fun y => k y ∨ (l y ∧ grant y)) r e x :=
  specialize l k e r rank f s variables facts closure earlier grant
"""
    kernel=check_kernel(source+assertion,["'Resolution."+name+"' does not depend on any axioms"
                                for name in ('exactClosure','specialize')])
    plan=compile_plan(rows)
    marked=replay(rows,plan)
    # Only the constructor can grant an image judgment. A new theorem
    # cannot discharge its own application by introducing a surrogate fact,
    # or orphan the application inside a cycle.
    for key in applications.keys() & residual.keys():
        ref=plan['references'][index[key]]
        require(ref is not None and plan['supports'][ref],'unjustified image refinement')
    proven={keys[i]:required[keys[i]] for i in marked}
    missing={keys[i]:required[keys[i]] for i in plan['residual']}
    # Group only after checking each exact support. Sharing a prerequisite
    # does not grant a conclusion or imply that distinct claims are equivalent.
    conditional=Counter(plan['references'][i] for i in plan['order']
                        if i not in marked and rows[i]['deps'] is not None)
    families=Counter()
    for ref,count in conditional.items():
        kinds={keys[p][0] for p in plan['supports'][ref]}
        families.update({kind:count for kind in kinds})
    report=dict(kernel=kernel,theorem=address(source),program=plan['program'],
                graph=address(rows),execution=address(plan),shapes=plan['shapes'],
                conjunctions=plan['steps'],gates=plan['gates'],required=len(rows),
                known=len(facts),established=len(proven),open=len(missing),
                leaves=len(rows)-len(joins)-len(facts),conditional=sum(conditional.values()),
                supports=len(conditional),unranked=len(rows)-len(plan['order']),
                dependentConclusions=dict(families),difference=address(sorted(missing.items())))
    return proven,missing,report,dict(keys=keys,rows=rows,plan=plan)
