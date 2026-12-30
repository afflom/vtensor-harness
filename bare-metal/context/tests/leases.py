"""Publication authority, including aliases, failure and legacy exclusion."""
import copy
import fcntl
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'system'))
from volume import coordinate,mount,ownership,session_plan


class Grants(unittest.TestCase):
    def test_scope(self):
        with tempfile.TemporaryDirectory() as tmp:
            parent=Path(tmp)
            alias=parent/'alias'
            alias.symlink_to(parent,target_is_directory=True)
            target=parent/'chat'
            with mount(target) as left:
                with mount(parent/'other') as right:
                    self.assertNotEqual(left.path,right.path)
                    with self.assertRaises(BlockingIOError),mount(alias/'chat'):
                        self.fail('admitted duplicate')
                    with self.assertRaises(BlockingIOError),mount(target):
                        self.fail('admitted duplicate')
                lock=os.open(parent,os.O_DIRECTORY|os.O_RDONLY)
                try:
                    with self.assertRaises(BlockingIOError):
                        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
                finally:
                    os.close(lock)
            self.assertEqual(list(parent.iterdir()),[alias])

    def test_settlement(self):
        with tempfile.TemporaryDirectory() as tmp:
            parent=Path(tmp)
            target=parent/'chat'
            lock=os.open(parent,os.O_DIRECTORY|os.O_RDONLY)
            try:
                fcntl.flock(lock,fcntl.LOCK_EX)
                with self.assertRaises(BlockingIOError),mount(target):
                    self.fail('admitted concurrent old owner')
            finally:
                os.close(lock)
            with self.assertRaises(InterruptedError),mount(target):
                raise InterruptedError
            self.assertEqual(list(parent.iterdir()),[])
            marker=parent/coordinate(target)
            marker.symlink_to(parent,target_is_directory=True)
            with self.assertRaises(OSError),mount(target):
                self.fail('followed a lease link')
            self.assertTrue(marker.is_symlink())
            marker.unlink()
            marker.mkdir(mode=0o700)
            with mount(target):
                self.assertTrue(marker.is_dir())
            self.assertTrue(marker.is_dir(),'removed unowned directory')

    def test_authority(self):
        self.assertEqual(session_plan(),(('parent',fcntl.LOCK_SH|fcntl.LOCK_NB),
            ('destination',fcntl.LOCK_EX|fcntl.LOCK_NB)))
        issued=json.loads((root/'system/decoder.json').read_text())
        pins=json.loads((root/'checks/provider.json').read_text())
        for mutation in (lambda g:g.reverse(),lambda g:g.pop(),
                         lambda g:g[-1].update(access='shared'),
                         lambda g:g[0].update(resource='unknown')):
            row=copy.deepcopy(issued)
            mutation(row['admission']['prismModel']['facets']['desiredState']['sessionOwnership'])
            record=json.dumps(row).encode()
            with self.assertRaisesRegex(ValueError,'unbound'):
                ownership(record,pins)
            with self.assertRaisesRegex(ValueError,'publication rights'):
                ownership(record,dict(pins,decoderRecord=hashlib.sha256(record).hexdigest()))


if __name__=='__main__':
    unittest.main()
