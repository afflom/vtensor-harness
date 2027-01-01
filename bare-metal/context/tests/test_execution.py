"""Falsify the inner worker transfer boundary without a model or an ELF."""
from instructions import effects
import unittest


class Transfers(unittest.TestCase):
    def test_address_and_multiplicity(self):
        self.assertEqual(effects(16,['bl #8','bl #-4','bl #-8','ret'],
                                {16:'first',24:'second'}),{'first':2,'second':1})

    def test_unresolved_control(self):
        for command in ('bl #4','br x1','blr x0','svc #0','eret','wfi','hvc #1','brk #0'):
            with self.subTest(instruction=command), self.assertRaises(ValueError):
                effects(0,[command],{})


if __name__=='__main__':
    unittest.main()
