"""Negative checks against a real guest transcript. No fixture allocator."""
from pathlib import Path
from unittest import TestCase, main
from unittest.mock import patch
import json
import lzma

from extent_replay import replay, stream, releases
from series import current


class Custody(TestCase):
    def test_coordinate_owners(self):
        import re
        folder = current()
        trace = (folder/'custody-declined.log').read_text()
        data = lzma.decompress((folder/'custody-declined.xz').read_bytes())
        record = json.loads((folder/'custody.json').read_bytes())
        owners = record['declined']['coordinates']
        self.assertEqual(replay(record['contract'],data,trace)['coordinates'],owners)
        for field in ['domain','codomain','forward_bytes','inverse_bytes','forward','inverse']:
            def change(line):
                return re.sub(r'\b'+field+r' (\d+)', lambda m:field+' '+str(int(m[1])+1),line)
            altered = re.sub('^COORDINATE.*$',lambda m:change(m[0]),trace,flags=re.M)
            self.assertNotEqual(trace,altered)
            with self.subTest(field=field), self.assertRaises(ValueError):
                replay(record['contract'],data,altered)
        changed=trace.replace('inverse '+str(owners[1]['address']),'inverse '+str(owners[0]['address']))
        with self.assertRaisesRegex(ValueError,'aliased'):
            replay(record['contract'],data,changed)

    def test_publication_and_directory(self):
        from grant_receipt import quote
        import re
        folder = current()
        trace = (folder/'custody-split.log').read_text()
        pages = [tuple(map(int,row)) for row in re.findall(
            r'^OWNERSHIP heap_pages_returned (\d+) capacity_before (\d+) capacity_after (\d+)$',trace,re.M)]
        capacity = [row[2] for row in pages]
        heap = [(n,b-n,b) for n,_,b in pages if n]
        _,_,_,_,page,_ = quote(trace)
        trial = json.loads((folder/'custody.json').read_text())['split']
        def check(log=trace,samples=capacity,deltas=heap,pins=trial['leases']):
            return releases(log,pages,samples,deltas,page,pins)
        self.assertEqual(check(),trial.get('workspaceReleases',[]))
        with self.assertRaises(ValueError):
            check(samples=[v+1 for v in capacity])
        with self.assertRaises(ValueError):
            check(deltas=heap+[(1,0,1)])
        if trial.get('workspaceReleases'):
            with self.assertRaises(ValueError):
                check(pins={})
            for field in ['transient_bytes','resident_pages','transient_pages']:
                with self.assertRaises(ValueError):
                    check(re.sub(field+r' (\d+)',lambda m:field+' '+str(int(m[1])+1 if field != 'transient_bytes' else 0),trace))

    def test_effective_lease_destination(self):
        folder = current()
        contract = json.loads((folder/'custody.json').read_text())['contract']
        data = lzma.decompress((folder/'custody-split.xz').read_bytes())
        word = contract['word']
        address = contract['space'] + word*contract['fields'].index('end')
        pc = next(pc for pc,kind in contract['sites'].items()
                  if kind=='/lease' and int(pc).to_bytes(word,'little') in data)
        def witness(dest, width):
            return b''.join(n.to_bytes(word,'little') for n in (dest,width,int(pc)))
        original = witness(address, word)
        self.assertIn(original, data)
        # An unrelated page can contain the exact same displacement.
        for replacement in (witness(address+contract['directory']['page'],word),
                            witness(address,word//2)):
            with self.assertRaisesRegex(ValueError,'wrong lease destination'):
                list(stream(contract, data.replace(original,replacement,1)))

    def test_mutations(self):
        folder = current()
        contract = json.loads((folder/'custody.json').read_text())['contract']
        data = lzma.decompress((folder/'custody-declined.xz').read_bytes())
        trace = (folder/'custody-declined.log').read_text()
        events = list(stream(contract,data))
        self.assertTrue(replay(contract,data,trace))
        def refuse(rows, why):
            with patch('extent_replay.stream', return_value=iter(rows)):
                with self.assertRaisesRegex(ValueError,why):
                    replay(contract,data,trace)
        def index(name):
            return next(i for i,r in enumerate(events) if r[0]==name)
        def edit(i,fields):
            action,s,free = events[i]
            return events[:i]+[(action,s._replace(**fields),free)]+events[i+1:]
        # A stale owner address after free and reuse must not disguise an
        # omitted acquisition. Drop a whole bracket to preserve nesting.
        i = index('admit')
        refuse(events[:i]+events[i:i+2]+events[i:],'ambiguous trial')
        with self.assertRaisesRegex(ValueError,'unreconciled page return'):
            replay(contract,data,trace.replace('heap_pages_returned 0','heap_pages_returned 1',1))
        i = index('/alloc')
        _,s,free = events[i]
        refuse(events[:i-1]+events[i+1:],'initial effect|unobserved')
        refuse(edit(i,dict(requests=s.requests+1)),'unaccounted')
        refuse(edit(i,dict(occupied=s.occupied+1)),'unaccounted')
        refuse(edit(i,dict(peakExtent=s.peakExtent+1)),'high water')
        refuse(edit(i,dict(end=s.end-1)),'lease')
        refuse(edit(i,dict(published=s.published+1)),'publication')
        refuse(events[:i]+[('/alloc',s,free|{s.base})]+events[i+1:],'nonlocal')
        i = index('/dealloc')
        refuse(edit(i,dict(live=events[i][1].live+1)),'unaccounted')
        refuse(events[:i]+events[i+1:],'unobserved|unpaired')
        refuse(events+events,'unobserved|lost search')
        with self.assertRaisesRegex(ValueError,'trailing event'):
            replay(contract,data+data,trace)
        with self.assertRaisesRegex(ValueError,'missing completion'):
            replay(contract,data[:-contract['word']],trace)


if __name__=='__main__':
    main()
