"""Counterexamples for compiler source ownership and staged emissions."""
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import compiler_inputs as inputs
from series import current


class Dependencies(unittest.TestCase):
    def test_path_grants(self):
        with TemporaryDirectory() as folder, patch.object(inputs,'base',Path(folder)):
            root = Path(folder)
            binary = root/'out'
            source = root/'two words.rs'
            source.touch()
            (root/'nested').mkdir()
            raw = str(source).replace(' ',r'\ ')
            row = str(binary)+': '+raw
            self.assertEqual(inputs.dependencies(binary, row), {source.name})
            absolute = str(root/'nested'/'..'/source.name).replace(' ',r'\ ')
            self.assertEqual(inputs.dependencies(binary,str(binary)+': '+absolute), {source.name})
            alias = root/'alias.rs'
            alias.symlink_to(source)
            for bad in [row+' '+raw,row+' '+absolute,row+'\n'+row,
                        row.replace('out:', 'other:'),str(binary)+': '+str(alias)]:
                with self.assertRaises(ValueError):
                    inputs.dependencies(binary,bad)

    def test_issue_required(self):
        with TemporaryDirectory() as folder, patch.object(inputs,'base',Path(folder)), \
                patch.object(inputs,'inventory',return_value=(set(),{'.local/system/admitted.rs'},{})):
            stage = Path(folder)/inputs.plan
            stage.mkdir(parents=True)
            with self.assertRaisesRegex(ValueError,'missing Rust'):
                inputs.staged(stage,True)
            (stage/'admitted.rs').touch()
            self.assertEqual(inputs.staged(stage,True), {'.local/system/admitted.rs'})
            nested = stage/'extra'
            nested.mkdir()
            (nested/'foreign.rs').touch()
            for linked in [False,True]:
                with self.assertRaisesRegex(ValueError,'unissued Rust'):
                    inputs.staged(stage,linked)

    def test_foreign_inputs(self):
        folder = current()
        receipt = inputs.read(folder/'compiler-inputs.json')
        for edit in [
            lambda r:r['inputs'].pop('guest'),
            lambda r:r['inputs']['native'].append('z.rs'),
            lambda r:r['inputs']['guest'].append('src/boot.rs'),
            lambda r:r['physical'].popitem(),
            lambda r:r.update(surface='other'),
            lambda r:r.update(firmware='other'),
        ]:
            changed = deepcopy(receipt)
            edit(changed)
            with self.assertRaises(ValueError):
                inputs.check(folder,changed,[])

    def test_substitution(self):
        folder = current()
        receipt = inputs.read(folder/'compiler-inputs.json')
        with patch.object(inputs,'staged'), patch.object(inputs,'digest',return_value='changed'):
            with self.assertRaisesRegex(ValueError,'changed .local/system/'):
                inputs.check(folder,receipt,['guest'])
        with patch.object(inputs,'staged'), \
                patch.object(inputs,'digest',side_effect=lambda p:receipt['physical'][str(p.relative_to(inputs.base))]), \
                patch.object(inputs,'demand',return_value=receipt['inputs']['guest'][1:]):
            with self.assertRaisesRegex(ValueError,'changed guest dependencies'):
                inputs.check(folder,receipt,['guest'])


if __name__ == '__main__':
    unittest.main()
