"""Tamper with dispatch sites, continuations, authority and CPU accounting."""
from copy import deepcopy
import unittest

from indirect import WORD, observation, parse, reconcile


class Transfers(unittest.TestCase):
    def setUp(self):
        # Two launch symbols, a literal gap and ordinary call/return sites.
        self.graph = ([(a*WORD,b*WORD) for a,b in [(0,1),(1,4),(5,8),(8,10)]],
                      {WORD:('bl',5*WORD), 2*WORD:('blr',None),
                       5*WORD:('br',None), 7*WORD:('ret',None), 9*WORD:('ret',None)},
                      {0:WORD}, {})
        self.lane = dict(calls=2,peak=1,open=[],edges=[
            [1,5,1],[2,8,1],[5,6,1],[7,2,1],[9,3,1]])

    def test_conservation(self):
        lane = deepcopy(self.lane)
        lane['edges'].pop()
        lane['open'].append(3)
        report = reconcile(self.graph,[self.lane,lane],2,2)
        self.assertEqual(report['open'],1)
        self.assertEqual(report['operations']['ret']['executions'],3)
        # Global continuation counts still balance when a return crosses CPUs.
        lane['edges'].append([9,3,1])
        self.lane['edges'].pop()
        with self.assertRaisesRegex(ValueError,'continuation balance'):
            reconcile(self.graph,[self.lane,lane],2,2)

    def test_addressability(self):
        for i, target in [(0,8),(1,0),(1,1),(1,4),(1,6),(1,10),(2,9),(3,3),(4,-1)]:
            with self.subTest(edge=i,target=target), self.assertRaises(ValueError):
                lane = deepcopy(self.lane)
                lane['edges'][i][1] = target
                reconcile(self.graph,[lane],1,1)

    def test_forgery(self):
        for change in (
            lambda l: l.update(peak=3),
            lambda l: l.update(calls=1),
            lambda l: l['edges'].pop(),
            lambda l: l['edges'].reverse(),
            lambda l: l['edges'].append(l['edges'][-1]),
            lambda l: l['edges'][0].__setitem__(2,0),
            lambda l: l['edges'][0].__setitem__(2,True),
            lambda l: l['edges'][0].__setitem__(0,3),
        ):
            lane = deepcopy(self.lane)
            change(lane)
            with self.assertRaises(ValueError):
                reconcile(self.graph,[lane],1,1)
        for grant,active in [(1,0),(2,1),(1,2)]:
            with self.assertRaises(ValueError):
                reconcile(self.graph,[self.lane],grant,active)
        with self.assertRaisesRegex(ValueError,'changed observed result'):
            observation(self.graph,[self.lane],['VALUES [2]'],['VALUES [3]'])

    def test_capture(self):
        raw = 'lane 0 1 1 0 0\nopen 8\nedge 4 20 1\ndone\n'
        self.assertEqual(parse(raw,0),[dict(calls=1,peak=1,open=[2],edges=[[1,5,1]])])
        for altered in (raw.replace('done',''),raw.replace('open 8','open 9'),
                        raw.replace('0 0','1 0'),raw.replace('0 0','0 1'),
                        raw.replace('lane 0','lane 1'),raw+'done\n'):
            with self.assertRaises(ValueError):
                parse(altered,0)


if __name__ == '__main__':
    unittest.main()
