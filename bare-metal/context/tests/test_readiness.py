"""Small counterexamples for the independent activation witness."""
import unittest
import re

from readiness import classify, resolutions, verify, read, base


class Readiness(unittest.TestCase):
    def setUp(self):
        self.graph = dict(page=4, bytes=10, bindings={
            'constant': [0, 4, 0, 1, 1, 2, 5],
            'varying': [2, 3, 0, 1, 1, 1, 0],
            'selected': [7, 3, 0, 1, 1, 1, 0],
        })
        self.relations = dict(layout=dict(input=['constant', 'varying'], readout=['selected']),
                              conditional=['varying'], groups=dict(routed=['selected']))

    def classify(self):
        return classify(self.graph, [], dict(layers=0, predictions=0), self.relations)

    def test_roles_are_independent_of_pitch(self):
        runs, bill = self.classify()
        self.assertEqual(runs, [[0, 2]])
        self.assertEqual(bill['demand']['invariant']['mappedBytes'], 4)
        self.assertEqual(bill['demand']['conditional']['mappedBytes'], 3)
        self.assertEqual(bill['demand']['selected']['mappedBytes'], 1)
        self.relations['conditional'].append('constant')
        self.assertEqual(self.classify()[0], [])

    def test_overlap_or_missing_operand(self):
        self.graph['bindings']['constant'][-1] -= 1
        with self.assertRaisesRegex(ValueError, 'gap or overlap'):
            self.classify()
        del self.graph['bindings']['selected']
        with self.assertRaisesRegex(ValueError, 'missing operand'):
            self.classify()

    def test_cost_units(self):
        trace = (base/'checks/fields/candidate.log').read_text()
        bill = read('checks/fields/readiness.json')
        for field, reason in [('direct_bytes', 'physical byte count'),
                              ('shared_fills', 'sealed pages'),
                              ('mapped_bytes', 'logical byte count')]:
            changed = re.sub(r'(?m)\b'+field+r' (\d+)',
                             lambda m: field+' '+str(int(m[1])+1), trace)
            with self.assertRaisesRegex(ValueError, reason):
                resolutions(changed, bill)

    def test_unbound_mapping(self):
        trace = (base/'checks/fields/board.log').read_text()
        with self.assertRaisesRegex(ValueError, 'unbound physical mapping'):
            verify(trace, read('checks/provider.json'), read('.local/system/graph.json'),
                   [], read('checks/fields/readiness.json'))


if __name__ == '__main__':
    unittest.main()
