"""Independent checks of A64 ownership and return closure."""
from itertools import combinations, product
import json
from copy import deepcopy
import struct
import sys
import unittest

from control import (DIRECT, WORD, consequence, intervals, instruction_graph, replay, settle,
                     transfer, verify_closure)
from instructions import decode


def subsets(items):
    return [set(group) for n in range(len(items)+1) for group in combinations(items, n)]


class Returns(unittest.TestCase):
    def test_all_binary_relations(self):
        # Compute the intersection of every closed interpretation, without
        # using propagation, scheduling, or the rank certificate.
        nodes = subsets((0, 1))
        for rules in subsets(list(product((0, 1), [(0,), (1,), (0, 1)]))):
            for facts in nodes:
                models = [m for m in nodes if facts <= m and all(
                    not set(inputs) <= m or result in m for result, inputs in rules)]
                least = set.intersection(*models)
                ranks = consequence(rules, facts)
                verify_closure(rules, facts, ranks)
                self.assertEqual(least, ranks.keys())
                for x in (0, 1):
                    changed = dict(ranks)
                    if x in changed:
                        del changed[x]
                    else:
                        changed[x] = len(ranks)
                    with self.assertRaises(ValueError):
                        verify_closure(rules, facts, changed)

    def test_recursive_return(self):
        # A recursive callee without a base case never returns. One
        # reachable base suffices to invalidate the caller's final call.
        spans = [(0, WORD), (WORD, 3*WORD)]
        graph = {0:('bl', WORD), WORD:('cbz', WORD), 2*WORD:('b', WORD)}
        self.assertEqual(settle(spans, graph, {})['possibleReturns'], 0)
        for escape in ('ret', 'br'):
            with self.assertRaisesRegex(ValueError, 'return beyond caller'):
                settle(spans, {**graph, 2*WORD:(escape, None)}, {})
        with self.assertRaisesRegex(ValueError, 'unowned fallthrough'):
            settle(spans, {**graph, 2*WORD:('blr', None)}, {})

    def test_conjunction(self):
        # Even equal callee and continuation coordinates are two premises.
        rules = [(1, (0, 0)), (2, (1, 3)), (3, (2,))]
        self.assertEqual(set(consequence(rules, {0})), {0, 1})
        with self.assertRaisesRegex(ValueError, 'unfounded'):
            verify_closure(rules, {0}, {0:0, 1:1, 2:2, 3:3})

    def test_archived(self):
        from processor import PROFILE
        from series import current
        directory = current()
        processor = json.loads((directory/'processor.json').read_bytes())
        control = json.loads((directory/'control.json').read_bytes())
        replay(control, processor, PROFILE)
        for mutation in (
            lambda r: r.update(image='unbound'),
            lambda r: r['summary'].update(words=0),
            lambda r: r['bodies'].pop(),
            lambda r: r['bodies'][0][1].pop(),
            lambda r: r['bodies'][0][1].reverse(),
            lambda r: r['bodies'][0].__setitem__(0, 0)
        ):
            altered = deepcopy(control)
            mutation(altered)
            with self.assertRaises(ValueError):
                replay(altered, processor, PROFILE)

    def test_decoders(self):
        with decode() as disassemble:
            for _, fixed, shift, bits, op in DIRECT:
                half = 1 << (bits-1)
                for delta in (-half, -1, 0, 1, half-1):
                    word = fixed | ((delta & (2*half-1)) << shift)
                    pc = WORD * half
                    asm, = disassemble(struct.pack('<I', word), pc)
                    self.assertEqual(transfer(pc, word, asm), (op, pc+WORD*delta))
                    with self.assertRaisesRegex(ValueError, 'disagreement'):
                        transfer(pc, word ^ (1 << shift), asm)


def linked():
    from processor import PROFILE, base, placement, symbols, verify
    data = (base/'image/kernel.elf').read_bytes()
    checked = verify(data, PROFILE, placement(data))
    _, funcs, text, _ = symbols(data)
    islands = []
    spans = intervals(data, text, checked['functions'], checked['literalBytes'], islands)
    ops = instruction_graph(data, text, spans)
    launches = {funcs[row['symbol']][0]:funcs[row['target']][0]
                for row in PROFILE['processor']['entries'].values()}
    report = settle(spans, ops, launches, islands)
    refused = 0
    for entry,site,word in islands:
        for pc,target in ((site,entry+WORD),(entry+WORD,site+2*WORD)):
            with unittest.TestCase().assertRaisesRegex(ValueError, 'island'):
                settle(spans,{**ops,pc:('b',target)},launches,islands)
        with unittest.TestCase().assertRaisesRegex(ValueError, 'foreign island'):
            settle(spans,{**ops,site-WORD:('b',entry)},launches,islands)
        with unittest.TestCase().assertRaisesRegex(ValueError, 'displaced'):
            settle(spans,ops,launches,[[a,b,0xd65f03c0 if a==entry else w] for a,b,w in islands])
        with unittest.TestCase().assertRaisesRegex(ValueError, 'target outside'):
            settle(spans,ops,launches,[item for item in islands if item[0]!=entry])
        refused += 5
    pool = next(b for (_, b), (a, _) in zip(spans, spans[1:]) if a != b)
    user = next(a for a, _ in spans if a > pool)
    site = next(pc for pc in sorted(ops) if pc > user and ops[pc][0] == 'bl')
    interior = next(a+WORD for a,b in spans if a > site and b-a > WORD)
    returning = next(a for a,b in spans if ops[b-WORD][0] == 'ret'
                     and not any(a <= p < b-WORD for p in ops))
    last = next(b-WORD for a,b in spans if ops[b-WORD][0]=='bl')
    edits = [
        (site, ('bl', pool), 'target outside'),
        (site, ('b', spans[-1][1]), 'target outside'),
        (site, ('bl', interior), 'target outside'),
        (site, ('cbz', next(iter(launches.values()))), 'bypassed boot'),
        (site, ('bl', next(iter(launches))), 'reentry'),
        (site, ('bl', site+1), 'alignment'),
        (last, ('bl', returning), 'return beyond caller'),
        (last, ('blr', None), 'unowned fallthrough'),
    ]
    for pc, replacement, reason in edits:
        with unittest.TestCase().assertRaisesRegex(ValueError, reason):
            settle(spans, {**ops, pc:replacement}, launches, islands)
    print('Verified', report['words'], 'linked words and rejected', len(edits)+refused,
          'invalid control relations')


if __name__ == '__main__':
    if sys.argv[1:] == ['--linked']:
        linked()
    else:
        unittest.main()
