"""Small counterexamples for the independent activation witness."""
import unittest
from series import current, compare_control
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

    def test_shared_pages_have_one_physical_identity(self):
        from collections import defaultdict
        domains = defaultdict(set)
        classify(self.graph, [], dict(layers=0, predictions=0), self.relations, domains=domains)
        self.assertEqual(dict(domains), dict(invariant={0,1}, conditional={0,1}, selected={1,2}))
        self.assertEqual(set().union(*domains.values()), {0,1,2})

    def test_exact_firmware_extent(self):
        from launcher import replay, unique
        import json
        directory = current()
        receipt = read(directory/'launcher.json')
        image = receipt['members']['firmware']
        n = image['bytes']
        page = read(directory/'footprint.json')['pageBytes']
        for size in (n-1,n+1,n+page,float(n)):
            image['bytes'] = size
            with self.subTest(size=size), self.assertRaisesRegex(ValueError, 'firmware|extent'):
                replay(receipt,directory)
        with self.assertRaisesRegex(ValueError, 'duplicate receipt key'):
            json.loads('{"firmware":{"bytes":0,"bytes":1}}',object_pairs_hook=unique)

    def test_single_owner_uses_address_domain(self):
        from directory import verify, differential
        from hashlib import sha256
        from struct import calcsize
        payload = bytes([0])
        stride = verify([3], 1, payload)
        self.assertEqual(stride, 1 << (8*calcsize('<Q')-1))
        differential(dict(width=1, page=1, runs=[[1,3]], stride=stride,
                          sha256=sha256(payload).hexdigest()))

    def test_extent_quotient(self):
        from directory import reconcile
        from copy import deepcopy
        folder=current()
        control=read(folder/'directory.json')
        readiness=read(folder/'readiness.json')
        footprint=read(folder/'footprint.json')
        reconcile(control,readiness,footprint)
        for field in ('stride','width','bytes','page','limit'):
            altered=deepcopy(control)
            altered[field]*=2
            with self.subTest(field=field),self.assertRaises(ValueError):
                reconcile(altered,readiness,footprint)
        changed=deepcopy(control)
        changed['runs'][0][0]+=1
        with self.assertRaises(ValueError):
            reconcile(changed,readiness,footprint)

    def test_package_projection(self):
        from launcher import replay
        from copy import deepcopy
        folder=current()
        control=read(folder/'launcher.json')
        for change in (lambda p:p['order'].reverse(),lambda p:p['layout'][0].pop(),
                       lambda p:p['uses'][p['root']].pop(),lambda p:p.pop('key')):
            altered=deepcopy(control)
            change(altered)
            with self.assertRaises(ValueError):
                replay(altered,folder)

    def test_physical_archive_counterexamples(self):
        import tempfile
        from zipfile import ZipFile, ZipInfo, BadZipFile
        from pathlib import Path
        from launcher import physical_ranges, verify_wire, identity
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'sample.pyz'
            values={'left':b'a','right':b'b'}
            with ZipFile(path,'x') as package:
                for name,payload in values.items():
                    package.writestr(ZipInfo(name),payload)
            layout=physical_ranges(list(values),{name:identity(x) for name,x in values.items()})
            def challenge():
                with ZipFile(path) as package:
                    verify_wire(path,package,layout)
            challenge()
            original=path.read_bytes()
            for raw in (b'x'+original,original+b'x',
                        original.replace(b'left',b'evil',1),
                        original[::-1].replace(b'tfel',b'live',1)[::-1]):
                path.write_bytes(raw)
                with self.assertRaises((ValueError,BadZipFile)):
                    challenge()

    def test_malformed_boot_extents(self):
        from placement import check
        trace = (current()/'save.log').read_text()
        expected = check(trace)
        for field in ('BOOT bank', 'secondary', 'heap', 'TEAM cpus', 'stack_bytes'):
            changed = re.sub(field+r' (\d+)', lambda m: field+' '+str(int(m[1])+1),
                             trace, count=1)
            self.assertNotEqual(changed, trace)
            with self.assertRaises(ValueError):
                check(changed, expected)
        with self.assertRaises(ValueError):
            check(trace+trace)
        with self.assertRaises(ValueError):
            check(trace, (expected[0]+expected[1], expected[1]))

    def test_cost_units(self):
        trace = (current()/'candidate.log').read_text()
        bill = read(current()/'readiness.json')
        for field, reason in [('direct_bytes', 'physical byte count'),
                              ('shared_fills', 'sealed pages'),
                              ('mapped_bytes', 'logical byte count')]:
            changed = re.sub(r'(?m)\b'+field+r' (\d+)',
                             lambda m: field+' '+str(int(m[1])+1), trace)
            with self.assertRaisesRegex(ValueError, reason):
                resolutions(changed, bill)

    def test_comparison_chain(self):
        import copy
        baseline = read(current()/'result.json')
        followup = {**baseline, 'previous':baseline['candidate'],
                    'stream':{'previous':copy.deepcopy(baseline['stream']['candidate'])}}
        compare_control(followup,baseline)
        followup['stream']['previous']['scoreDigests'].pop()
        with self.assertRaisesRegex(ValueError, 'comparison baseline changed'):
            compare_control(followup,baseline)

    def test_rejects_missing_or_recounted_activation(self):
        from continuity import validate
        trace = (current()/'board.log').read_text()
        for field, message in [('BINDINGS active', 'invalid activation coverage'),
                               ('RESIDENCY shared_pages', 'incomplete activation and projection union'),
                               ('INTEGRITY sealed_pages', 'missing or duplicated integrity coverage')]:
            changed = re.sub(r'^'+field+r' (\d+)', lambda m: field+' '+str(int(m[1])+1),
                             trace, count=1, flags=re.M)
            self.assertNotEqual(changed, trace)
            with self.assertRaisesRegex(ValueError, message):
                validate(changed)

    def test_sealed_acquisition(self):
        from readiness import acquisition
        model = read('system/decoder.json')['admission']['prismModel']['facets']['desiredState']
        graph = read('.local/system/graph.json')
        runs,bill = classify(graph,read('.local/system/stages.json'),read('.local/operands.json')['parameters'],
                             model['execution']['relations'])
        trace = (current()/'board.log').read_text()
        check = lambda text: acquisition(text,model['acquisition'],runs,bill)
        check(trace)
        evidence, = re.findall('^ACQUISITION .+$',trace,re.M)
        for field in ['capacity','participants','pages','peak','spans','stage_ns','join_ns','plan_ns','cpu_ns']:
            bad = re.sub(' '+field+r' \d+', ' '+field+' 0', evidence)
            self.assertNotEqual(evidence,bad)
            with self.assertRaises(ValueError):
                check(trace.replace(evidence,bad))
        for text in (trace.replace(evidence,''), trace+evidence+'\n',
                     trace.replace(evidence,'')+evidence+'\n', trace.replace('prepare_seconds ', 'prepare_seconds 0\n')):
            with self.assertRaises(ValueError):
                check(text)

    def test_unbound_mapping(self):
        trace = (current()/'board.log').read_text()
        with self.assertRaisesRegex(ValueError, 'unbound physical mapping'):
            verify(trace, read('checks/provider.json'), read('.local/system/graph.json'),
                   [], read(current()/'readiness.json'))


if __name__ == '__main__':
    unittest.main()
