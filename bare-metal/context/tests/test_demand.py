"""Independent finite byte and invocation oracles for the authority projection."""
from collections import defaultdict
from itertools import product
import unittest

from demand import envelopes, placement, project, verify, verify_finite


class Demand(unittest.TestCase):
    def test_byte_coverage(self):
        # Enumerating bytes here gives an independent oracle for tests.
        # Neither the compiler nor the receipt checker enumerates addresses.
        sp,link,pc,arg=[['register',i,1] for i in range(4)]
        choices=list(product(('LOAD','STORE'),(None,-2,-1,0,1),(1,2,3)))
        for a,b in product(choices,repeat=2):
            mem={}
            source=[]
            tagged=[]
            exact=set()
            for i,(op,at,n) in enumerate((a,b)):
                mem[i,0]=op,n,at
                source.append([i,0,op,n,None if at is None else str(at)])
                if at is None:
                    tagged.append([i,0,arg,'0'])
                for x in range(n):
                    exact.add((op,at is None,x if at is None else at+x))
            plan=project(dict(footprint=source,addresses=tagged))
            verify(mem,[(0,None),(1,None)],tagged,plan,(sp,link,pc))
            self.assertFalse(plan['operands'])
            self.assertEqual(exact,{(op,port==arg,x) for op,port,lo,hi in plan['spans']
                                    for x in range(int(lo),int(hi))})
            if plan['spans']:
                plan['spans'].pop()
                with self.assertRaises(ValueError):
                    verify(mem,[(0,None),(1,None)],tagged,plan,(sp,link,pc))

    def test_calls(self):
        local={0:(-12,0),1:(-8,2),2:(-16,0)}
        edges={0:[(1,-12),(1,-20)],1:[(2,-8)]}
        self.assertEqual(envelopes(local,edges),{0:(-44,0),1:(-24,2),2:(-16,0)})
        # Opposite translations in a recursive component cancel.
        self.assertEqual(envelopes({0:(-1,0)},{0:[(1,5)],1:[(0,-5)]}),{0:(-1,0),1:(-6,-5)})
        for shift in (-1,1):
            graph={0:[(1,0)],1:[(2,shift)],2:[(1,0)]}
            self.assertEqual(envelopes({2:(-1,0),3:(0,0)},graph),
                             {0:None,1:None,2:None,3:(0,0)})
            self.assertEqual(envelopes({},graph),{})

    def test_independent_walks(self):
        # All labelled graphs on two bases. Enumerate simple paths and
        # simple cycles without sharing the compiler's fixed point.
        local={0:(-2,0),1:(0,1)}
        for labels in product((None,-1,0,1),repeat=len(local)**2):
            edges=defaultdict(list)
            for (u,v),label in zip(product(local,repeat=2),labels,strict=True):
                if label is not None:
                    edges[u].append((v,label))
            def walk(u,d,seen):
                if u in seen:
                    if seen[u]!=d:
                        raise OverflowError
                    return []
                return [d+x for x in local[u]]+[x for v,w in edges[u]
                    for x in walk(v,d+w,{**seen,u:d})]
            bounds=envelopes(local,edges)
            verify_finite(local,edges,bounds)
            for u in local:
                try:
                    xs=walk(u,0,{})
                except OverflowError:
                    self.assertIsNone(bounds[u])
                    continue
                self.assertEqual(bounds[u],(min(xs),max(xs)))
                for limit in range(7):
                    candidates=[base for base in range(limit+1) if all(0<=base+x<=limit for x in xs)]
                    self.assertEqual(placement(bounds[u],0,limit,limit+1),
                                     (min(candidates),max(candidates)) if candidates else None)

    def test_extrema_require_independent_witnesses(self):
        edges={0:[(1,-2)],1:[(0,2)]}
        for forged in ({0:(-1,0),1:(0,2)}, {0:(-3,0),1:(-1,2)}, {1:(0,2)}):
            with self.assertRaises(ValueError):
                verify_finite({0:(0,0),1:(0,0)},edges,forged)

    def test_overflow(self):
        with self.assertRaises(ValueError):
            placement((-16,16),0,(1<<64)+16,1<<64)
        self.assertEqual(placement((8,24),16,40,1<<64),(8,16))
        self.assertIsNone(placement((-16,0),240,256,256))
        # A demanded base coordinate is allowed at the exclusive endpoint.
        # The first accessed byte and the last byte must both be in range.
        self.assertIsNone(placement((-512,0),0,256,1<<64))
        self.assertEqual(placement((-512,0),0,512,1<<64),(512,512))
        self.assertEqual(placement((-512,8),10,530,1<<64),(522,522))
        self.assertIsNone(placement(None,0,1<<64,1<<64))
        self.assertIsNone(placement((-(1<<64)-1,0),0,1<<64,1<<64))


if __name__=='__main__':
    unittest.main()
