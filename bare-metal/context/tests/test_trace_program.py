"""Independent falsifiers for ordered effects, ABI sources and physical grants."""
import sys
import unittest
from copy import deepcopy
from pathlib import Path
from completion import load
from series import current
from trace_laws import Ports,Traces,derive
from trace_program import read_domain,settle
from reply_flow import Slice,literal,successor
from provider_authority import Image
from transfer_law import Machine
from transition import origins,separation
from control import WORD


class TraceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.programs=load(folder/'completion.json')['programs']
        cls.machine=Machine()
        cls.ports=Ports(cls.machine)

    def test_read_identity(self):
        x=self.ports.named['x0']
        w=self.ports.named['w0']
        t=('unique',0,w[2])
        def trace(*steps):
            return origins([steps],0,{'inputs':[x]},[None])
        read=('LOAD',t,())
        extend=('INT_ZEXT',x,(t,))
        self.assertEqual(trace(read,extend),[['read',0,0,w[2]]])
        self.assertEqual(trace(),[['incoming',list(x)]])
        for bad in ((read,extend,('LOAD',w,())),(read,('COPY',x,(t,))),
                    (extend,read),(('LOAD',w,()),), (('INT_ZEXT',x,(x,)),)):
            with self.assertRaises(ValueError):trace(*bad)

    def test_guard(self):
        x=self.ports.named['x0']
        p=('unique',0,1)
        def split(limit):
            row=[('INT_LESS',p,(x,('const',limit,x[2]))),
                 ('CBRANCH',None,(('ram',2*WORD,x[2]),p))]
            return separation(self.machine,[(0,0,row)],x,2)
        self.assertEqual(split(2),[2*WORD,WORD])
        for limit in [1,3]:
            with self.assertRaises(ValueError):split(limit)

    def test_reply_domain(self):
        x=self.ports.named['x0']
        w=self.ports.named['w0']
        src=self.ports.named['x1']
        base=2**(8*x[2]-1)
        def action(table):
            observed=[]
            for i in range(len(table)):
                s=Slice(Image('table',bytes(table),[(0,base,len(table),'R',len(table))]))
                s.put(x,literal(i,x[2]))
                s.instruction(0,[('INT_ADD',src,(x,('const',base,x[2]))),
                                 ('LOAD',('unique',0,1),(src,)),
                                 ('INT_ZEXT',x,(('unique',0,1),))])
                self.assertEqual(s.read(w),literal(table[i],w[2]))
                observed.append(s.read(x))
                self.assertEqual(s.segments.settle()['uses']['R'],1)
            return observed
        self.assertTrue(successor(action([0,1,2]),3))
        self.assertFalse(successor(action([0,2,1]),3))
        with self.assertRaises(ValueError):successor(action([0,1]),3)
        state=Slice(Image('input',b'',[(0,base,1,'RW',0)]))
        state.put(x,literal(0,x[2]))
        state.instruction(0,[('LOAD',w,(src,))])
        self.assertFalse(successor([state.read(x)],1))

    def test_lifetime(self):
        data=bytes(range(3*WORD))
        text=(0,0,WORD,'RE',WORD)
        table=(WORD,WORD,2*WORD,'R',WORD)
        for invalid in [(text,text),(text,(*table[:3],'RWE',WORD)),(text,(0,*table[1:]))]:
            with self.assertRaises(ValueError):Image('image',data,invalid)
        with self.assertRaises(ValueError):Image('image',bytearray(data),[text])
        view=Image('image',data,[text,table])
        for args in [('RW',WORD,1),('RE',WORD,WORD),('RE',1,WORD),('R',WORD,WORD+1)]:
            with self.assertRaises(ValueError):
                with view.borrow(*args):pass
        with view.borrow('R',WORD,WORD) as first:
            with self.assertRaises(InterruptedError):
                with view.borrow('R',WORD,WORD) as other:
                    self.assertIs(first._view.obj,other._view.obj)
                    raise InterruptedError()
            with self.assertRaises(ValueError):view.settle()
            self.assertIsInstance(first[:],bytes)
        with self.assertRaises(ValueError):len(first)
        self.assertEqual(view.settle()['uses'],{'R':2,'R bytes':2*WORD})
        with self.assertRaises(ValueError):view.settle()
        with self.assertRaises(ValueError):view.read(WORD,1)

    def test_frontiers(self):
        for name,facts in load(folder/'linked-proofs.json')['images'].items():
            sites=[p['caller']['site'] for p in self.programs[name]['trace']['paths']]
            self.assertEqual([pc for pc,_,_ in facts['initial']],sites)
            self.assertEqual([pc for pc,_,_ in facts['replies']],sites)
            for _,yes,no in facts['replies']:
                self.assertNotEqual(yes['equations'],no['equations'])
                self.assertFalse(no['handoff'] or any(s[-1] for s in no['stores']))
                self.assertTrue(yes['lookups'])

    def test_order_and_alias(self):
        # Bind two separate memory replies on one instruction.
        from instructions import decode
        word=bytes.fromhex('400440a9')  # ldp x0, x1, [x2]
        with decode() as llvm:
            line,=llvm(word,0)
        row,=self.machine.lift(word,0,{},{})[0]
        self.assertIsNotNone(derive(self.ports,0,line,row))
        with self.assertRaises(ValueError):
            derive(self.ports,0,line.replace('x0','x3'),row)
        self.assertIsNone(derive(self.ports,0,line,list(reversed(row))))
        # Swap the independent reads after defining both addresses. This
        # must change the equations even with the same event widths.
        ordered,_=derive(self.ports,0,line,row)
        swapped,_=derive(self.ports,0,line,[row[i] for i in (0,2,3,1,4,5)])
        self.assertNotEqual(ordered,swapped)
        program=Traces(self.machine)
        program.begin(0)
        with self.assertRaises(ValueError):
            program.observe(WORD,int.from_bytes(word,'little'),line,row)

    def test_locations(self):
        for b in self.programs.values():
            replay=b['trace']
            self.assertEqual(read_domain(b),replay['reads'])
            mapping=replay['reads'][3]
            for extra in ([mapping],[[mapping[0],mapping[1],'RW',*mapping[3:]]]):
                with self.assertRaises(ValueError):
                    read_domain(dict(b,mappings=b['mappings']+extra))
            with self.assertRaises(ValueError):
                read_domain(dict(b,mappings=[m for m in b['mappings'] if m!=mapping]))
            for start,_,_,frame in replay['applications']:
                if not frame:continue
                region,=[r for r in b['regions'] if r['start']==start]
                self.assertTrue(settle(region,frame))
                self.assertFalse(settle(region,None))
                for target in ['accesses','system','retirements']:
                    with self.assertRaises(ValueError):
                        settle(dict(region,**{target:[0]}),frame)
                altered=deepcopy(region)
                altered['placement']['pending'].append(start)
                with self.assertRaises(ValueError):settle(altered,frame)


if __name__=='__main__':
    folder=Path(sys.argv[1]) if sys.argv[1:] else current()
    unittest.main(argv=sys.argv[:1])
