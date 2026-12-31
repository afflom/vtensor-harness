"""Negative checks against a real guest transcript. No fixture allocator."""
from pathlib import Path
from unittest import TestCase, main
from unittest.mock import patch
import json
import lzma

from extent_replay import replay, stream
from series import current


class Custody(TestCase):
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
