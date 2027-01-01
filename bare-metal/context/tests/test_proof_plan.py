"""Differential and adversarial checks on the compiled proof relation."""
from copy import deepcopy
from itertools import product
import subprocess
import unittest

from proof_plan import compile_plan,replay,resolve
from families import address


def row(i,deps=None,known=False):
    return dict(claim=address(i),deps=deps,seed=address(['fact',i]) if known else None,
                law=None if deps is None else address('rule'))


class Programs(unittest.TestCase):
    def test_all_binary_graphs(self):
        # Two input slots, two arbitrary conjunctions or absent rules.
        # Compare specialization under every subset of newly satisfied leaves
        # to fresh saturation, including self-loops and mutual recursion.
        cases=[]
        rows=[]
        width=4
        for pair in product([None,*range(1<<width)],repeat=2):
            base=len(rows)
            rows.extend([row(base),row(base+1)])
            for mask in pair:
                deps=None if mask is None else [base+i for i in range(width) if mask & (1<<i)]
                rows.append(row(len(rows),deps))
            cases.append(range(base,len(rows)))
        plan=compile_plan(rows)
        replay(rows,plan)
        for case in cases:
            leaves=[i for i in case if rows[i]['deps'] is None]
            for mask in range(1<<len(leaves)):
                grants={p for j,p in enumerate(leaves) if mask & (1<<j)}
                known=set(grants)
                while True:
                    new=known|{i for i in case if rows[i]['deps'] is not None
                               and known.issuperset(rows[i]['deps'])}
                    if known==new:
                        break
                    known=new
                projected={i for i in case if (ref:=plan['references'][i]) is not None
                           and grants.issuperset(plan['supports'][ref])}
                self.assertEqual(projected,known)

    def test_distinct_consumers(self):
        rows=[row(0),row(1),row(2,[0,1]),row(3,[1,0,1]),row(4,[2,3]),row(5,[])]
        plan=compile_plan(rows)
        self.assertEqual(replay(rows,plan),{5})
        self.assertEqual(len(set(plan['references'][2:5])),1)
        self.assertEqual(len(set(plan['terms'])),len(rows))
        self.assertLess(plan['gates'],plan['steps'])
        for field,value in [('steps',0),('gates',0),('shapes',[])]:
            with self.assertRaises(ValueError):
                replay(rows,dict(plan,**{field:value}))
        for field in ['order','supports','residual','references']:
            forged=deepcopy(plan)
            forged[field].pop()
            with self.assertRaises(ValueError):
                replay(rows,forged)
        # The support survives permutation, the ordered proof must not.
        for field,value in [('deps',[1,0]),('law','other'),('claim','foreign')]:
            changed=deepcopy(rows)
            changed[2][field]=value
            with self.assertRaises(subprocess.CalledProcessError):
                replay(changed,plan)
        changed=deepcopy(rows)
        changed[1]=row(1,known=True)
        with self.assertRaises(ValueError):
            replay(changed,plan)
        changed[0]=row(0,known=True)
        self.assertEqual(replay(changed,compile_plan(changed)),set(range(len(rows))))

    def test_unranked(self):
        rows=[row(0,[1]),row(1,[0]),row(2,[0]),row(3,known=True)]
        plan=compile_plan(rows)
        self.assertEqual(replay(rows,plan),{3})
        for bad in [dict(seed='wrong'),dict(law=None),dict(deps=[False])]:
            with self.assertRaises(ValueError):
                replay([dict(rows[0],**bad),*rows[1:]],plan)
        plan['order'].extend([0,1,2])
        with self.assertRaises(ValueError):
            replay(rows,plan)

    def test_preserve_authority(self):
        key=('consequence',0)
        guard=('authority',0)
        baseline={key:'answer',guard:'permission'}
        deps=[(key,[guard])]
        for new,facts,rules in [({key:'wrong'},{},{}),({key:'answer'},{},{key:[]}),
                                ({guard:'permission'},{guard:'permission'},{}),
                                ({guard:'permission'},{},{guard:[]}),
                                ({key:'answer'},{key:'answer'},{})]:
            with self.assertRaises(ValueError):
                resolve({},baseline,deps,new,facts,rules,{})
        surrogate=('surrogate',0)
        for ps in ([guard],[surrogate]):
            with self.assertRaisesRegex(ValueError,'unjustified image refinement'):
                resolve({},baseline,deps,{guard:'permission',surrogate:'x'},
                        {surrogate:'x'},{guard:ps},{})

    def test_numerical_application(self):
        from arithmetic_proof import audit_applications
        from completion import load
        from series import current
        receipt=load(current()/'arithmetic.json')
        cert=receipt['certificate']
        plans={key[1]:claim[1] for key,claim in receipt['introduced']}
        keys=[]
        rows=[]
        for tag in plans:
            start=len(rows)
            keys.extend((kind,tag) for kind in
                ('machine operand admission','admitted contribution bound','admitted prefix safety',
                 'absolute contribution bound','signed prefix safety'))
            rows.extend([row(start),row(start+1,known=True),row(start+2,[start+1]),
                         row(start+3,[start+1,start]),row(start+4,[start+3,start+2])])
        graph=dict(keys=keys,rows=rows,plan=compile_plan(rows))
        audit_applications(cert,plans,graph)
        for deps in ([],[1],[1,4],[0,1]):
            altered=deepcopy(rows)
            altered[3]['deps']=deps
            with self.assertRaises(ValueError):
                audit_applications(cert,plans,dict(graph,rows=altered))
        with self.assertRaises(ValueError):
            audit_applications(dict(cert,theorems=[]),plans,graph)


if __name__=='__main__':
    unittest.main()
