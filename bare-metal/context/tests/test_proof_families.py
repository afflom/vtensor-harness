"""Counterexamples for the independent proof projections."""
from copy import deepcopy
import gzip
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

from arithmetic_proof import reify
from linked_proofs import separation, load, WORD
from series import current


class ProofFamilies(unittest.TestCase):
    def test_failure_evidence(self):
        from indirect import parse
        from record_observer import diagnostic
        raw='lane 0 0 0 1 0\ndone\n'
        with TemporaryDirectory() as saved:
            root=Path(saved)
            with self.assertRaisesRegex(ValueError,'unsettled transfer'):
                with diagnostic(root) as work:
                    lane=work/'decoder'
                    lane.mkdir()
                    (lane/'profile').write_text(raw)
                    (lane/'session').write_text('unrelated')
                    (lane/'sites').symlink_to(lane/'session')
                    parse(raw,0)
            report,=root.iterdir()
            self.assertEqual({p.name for p in report.iterdir()},{'failure.txt','decoder.profile.gz'})
            self.assertEqual(gzip.decompress((report/'decoder.profile.gz').read_bytes()).decode(),raw)

    def test_indices(self):
        form=dict(free='i',value=['sum','j',['mul',['read','x','i','j'],['read','w','j']]])
        graph=dict(shape=[None,7],incidence=dict(x=[0,1],w=[1]))
        bounds=dict(x=3,w=5)
        law=reify(form,graph,bounds)
        self.assertEqual(law[2],7)
        renamed=dict(free='a',value=['sum','b',['mul',['read','x','a','b'],['read','w','b']]])
        self.assertEqual(law,reify(renamed,graph,bounds))
        for axis in ('i','unknown'):
            altered=deepcopy(form)
            altered['value'][1]=axis
            with self.assertRaises(ValueError):
                reify(altered,graph,bounds)
        with self.assertRaises(ValueError):
            reify(form,dict(graph,incidence=dict(x=[1,0],w=[1])),bounds)
        with self.assertRaises(ValueError):
            reify(form,graph,dict(x=3))

    def test_refusal(self):
        # The comparison observes only the ABI result. Supplying a different
        # source, separating only a proper subset or aliasing exits is invalid.
        result=('register',0,WORD)
        flag=('register',WORD,1)
        machine=SimpleNamespace(modulus=1<<(WORD*8))
        def decide(limit,target,source=result):
            test=('INT_LESSEQUAL',flag,(('const',limit,WORD),source))
            branch=('CBRANCH',None,(('ram',target,WORD),flag))
            return separation(machine,[(0,None,[test]),(WORD,None,[branch])],result,3)
        self.assertEqual(decide(3,3*WORD),[2*WORD,3*WORD])
        for args in [(2,3*WORD),(4,3*WORD),(3,2*WORD),(3,3*WORD,flag)]:
            with self.assertRaises(ValueError):
                decide(*args)

    def test_dependencies(self):
        folder=current()
        arithmetic=load(folder/'arithmetic.json')
        inventory=load(folder/'completion.json')['summary']
        linked=load(folder/'linked-proofs.json')
        self.assertEqual(arithmetic['baseline'],inventory['missing'])
        self.assertEqual(linked['baseline'],inventory['missing'])
        self.assertEqual(linked['scope'],inventory['scope'])
        self.assertEqual(len(linked['images']),inventory['images'])
        edges={tuple(k):list(map(tuple,v)) for k,v in arithmetic['blocked']}
        introduced={tuple(k) for k,_ in arithmetic['introduced']}
        for tag in load(folder/'carriers.json'):
            machine='machine operand admission',tag
            bound='absolute contribution bound',tag
            self.assertIn(machine,introduced)
            self.assertEqual(edges[bound],[machine])
            self.assertEqual(edges['signed prefix safety',tag],[bound])
        self.assertEqual(arithmetic['outstanding'],
                         sum(v['open'] for v in inventory['counts'].values())+len(introduced))

    def test_linked_coordinates(self):
        folder=current()
        proof=load(folder/'linked-proofs.json')
        images=load(folder/'completion.json')['programs']
        self.assertEqual(set(proof['images']),set(images))
        for name,record in proof['images'].items():
            binary=images[name]
            self.assertEqual(record['image'],binary['image'])
            self.assertEqual(record['entry'],binary['finite']['entry'])
            self.assertEqual(sorted([root,target] for _,root,target,_ in record['launches']),
                             binary['launches'])
            # Cross-check transfers against the independently projected
            # continuation records, preserving caller PCs and owner identity.
            expected={(r['start'],r['start']+i*WORD) for r in binary['regions']
                      for i,op,to,*_ in r['continuity']['outgoing']
                      if op=='bl' and to==record['entry']}
            actual=[(row['owner'],row['site']) for row in record['callers']]
            self.assertEqual(sorted(expected),sorted(actual))
            for row in record['callers']:
                self.assertEqual(row['site']+WORD,row['continuation'])
                self.assertNotEqual(row['success'],row['refusal'])
            self.assertEqual(sum(len(view[1]) for *_,view in record['vectorDemand']),
                             record['counts'].get('reads',0))


if __name__=='__main__':
    unittest.main()
