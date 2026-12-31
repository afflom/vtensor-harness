"""Independent assembler challenges to linked continuation analysis."""
from pathlib import Path
import re
import struct
import subprocess
from tempfile import TemporaryDirectory
import unittest

from control import WORD, transfer, closed_calls
from instructions import decode, output
from transfer_law import Machine, forget, meet, relationships

# Assemble all cases together. Even byte-sized overlaps with a saved
# continuation invalidate it. Test both sides of the exact interval.
SAVE = 'stp x29,x30,[sp,#-16]!'
RESTORE = 'ldp x29,x30,[sp],#16'
CASES = {
    'identity':['ret'],
    'wrong':['ret x2'],
    'move':['mov x1,x30','mov x30,xzr','ret x1'],
    'partial':['mov w30,w0','ret'],
    'call':['bl .','ret'],
    'indirect':['blr x30','ret'],
    'nested':[SAVE,'bl .',RESTORE,'ret'],
    'misaligned':['sub sp,sp,#16','ret'],
    'variable':[SAVE,'strb w2,[x0]',RESTORE,'ret'],
    'aliased':[SAVE,'add x1,sp,#8','strb w2,[x1]',RESTORE,'ret'],
    'taken':['cbz x0,1f','mov x30,xzr','1: ret'],
    'loop':['1: sub x0,x0,#1','cbnz x0,1b','ret'],
    'loop_loss':['1: cbz x0,2f','mov w30,w1','b 1b','2: ret'],
    'dead':['b 1f','mov x30,xzr','1: ret'],
    'split':['cbz x0,1f','ret','1: bl .','ret'],
    'unused':[SAVE,'strb w2,[x0]','add sp,sp,#16','ret'],
    'conditional':['csel x30,x1,x30,eq','ret'],
    'relocated':['mov x29,sp','sub sp,sp,#16','mov sp,x29','ret'],
    'external':['hvc #0','ret'],
    'shifted':['sub sp,sp,#1,lsl #12','add sp,sp,#2,lsl #12','sub sp,sp,#1,lsl #12','ret'],
    'terminal':['cbz x0,1f','bl 2f','1: ret','2: b 2b'],
    'dynamic':['cbz x0,1f','mov x30,xzr','br x1','1: ret'],
    'nonaffine':[SAVE,'add x1,sp,x0','strb w2,[x1]',RESTORE,'ret'],
    'atomic':[SAVE,'add x1,sp,#8','stxr w0,x2,[x1]',RESTORE,'ret'],
    'atomic_unknown':[SAVE,'add x1,sp,x0','stxr w0,x2,[x1]',RESTORE,'ret'],
    'escape':[SAVE,'add x0,sp,#8','blr x1',RESTORE,'ret'],
}
for k in range(16):
    CASES['write'+str(k)]=[SAVE,f'strb w2,[sp,#{k}]',RESTORE,'ret']


def assemble():
    root=Path(__file__).resolve().parents[1]
    with TemporaryDirectory() as temp:
        path=Path(temp)/'frame.o'
        sysroot=root.parent/'.local/sysroot'
        flags=['--sysroot',str(sysroot)] if sysroot.exists() else []
        body='\n'.join(ins for code in CASES.values() for ins in code)
        source='#![no_std]\ncore::arch::global_asm!(r#".section .text.frames,"ax"\n'+body+'\n"#);'
        subprocess.run(['rustc','--edition','2021','--crate-type','lib','--target','aarch64-unknown-none',
                        *flags,'--emit=obj','-o',path,'-'],input=source.encode(),check=True)
        dump=output('readelf','-x','.text.frames',path)
        data=b''.join(bytes.fromhex(word) for line in dump.splitlines() if line.lstrip().startswith('0x')
                      for word in line.split()[1:5] if re.fullmatch('[a-f0-9]{8}',word))
        assert len(data)==sum(map(len,CASES.values()))*WORD
        return data


class Continuations(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.machine=Machine()
        cls.cases={}
        cls.inputs={}
        image=assemble()
        at=0
        with decode() as llvm:
            for key,source in CASES.items():
                end=at+len(source)*WORD
                code=image[at:end]
                transfers,operands={},{}
                for i,((word,),op) in enumerate(zip(struct.iter_unpack('<I',code),llvm(code,at),strict=True)):
                    pc=at+i*WORD
                    out=transfer(pc,word,op)
                    if out:
                        transfers[pc]=out
                        operands[pc]=op
                cls.inputs[key]=(code,at,transfers,operands)
                cls.cases[key]=cls.machine.solve(*cls.inputs[key],set())
                at=end

    def test_dataflow(self):
        for name in ['identity','move','loop','dead','relocated','unused','shifted']:
            self.assertEqual(self.cases[name]['returns'][0][1:],[True,True,[]],name)
        for name in ['wrong','partial','call','indirect','aliased','taken','loop_loss','conditional','atomic','atomic_unknown']:
            self.assertFalse(self.cases[name]['returns'][0][1],name)
        self.assertEqual(self.cases['misaligned']['returns'][0][1:3],[True,False])
        self.assertEqual([r[1] for r in self.cases['split']['returns']],[True,False])

    def test_ranges(self):
        for k in range(16):
            self.assertEqual(self.cases['write'+str(k)]['returns'][0][1],k<8)
        facts={('slot',-1,2):('link',0,0)}
        forget(facts,('slot',0,1),self.machine.modulus)
        self.assertFalse(facts)

    def test_dependencies(self):
        for name,expected in [('nested',{'callee','save','reload'}),('variable',{'alias','save','reload'}),
                              ('external',{'external'}),('escape',{'callee','save','reload'}),
                              ('nonaffine',{'alias','save','reload'})]:
            row=self.cases[name]
            _,lr,sp,premises=row['returns'][0]
            self.assertTrue(lr and sp)
            self.assertEqual({row['conditions'][j][1] for j in premises},expected)
        self.assertEqual(meet({'a':('link',0,1)},{'a':('link',0,2)}),{'a':('link',0,3)})
        self.assertFalse(meet({'a':('link',0,1)},{'a':('stack',0,2)}))

    def test_dynamic_entrance(self):
        body,start,transfers,operands=self.inputs['dynamic']
        site,=[pc for pc,(op,_) in transfers.items() if op=='br']
        calls={}
        class Recorder:
            def instance(self,kind,coord,claim,basis,env,premises=()):
                calls[kind]=premises
        region=dict(start=start,words=len(body)//WORD,continuity=self.cases['dynamic'],
                    returns=[[i,operands[start+i*WORD]] for i,*_ in self.cases['dynamic']['returns']],
                    accesses=[],system=[],code='test')
        image=dict(machine=self.machine.profile,regions=[region],control='test',launches=[],mappings=[])
        relationships('test',image,transfers,set(),Recorder(),lambda *args:None,'test')
        self.assertIn(('indirect targets',('test',site)),calls['relative return'])
        self.assertIn(('entry and exception authority','test'),calls['return target'])

    def test_separation(self):
        from transfer_law import separated_family, OPEN
        apply=separated_family(self.machine.width)
        def uses(key):
            return [item for item in self.cases[key]['conditions'] if item[1] in ('save','reload','alias')]
        direct=['owner','code',uses('nested')]
        self.assertEqual(apply(direct),direct)
        self.assertIs(apply(['owner','code',uses('variable')]),OPEN)
        invalid=uses('nested')
        with self.assertRaises(ValueError):
            apply(['owner','code',[row for row in invalid if row[1]!='save']])
        with self.assertRaises(ValueError):
            apply(['owner','code',[row if row[1]!='save' else
                 [*row[:2],row[2]+1,*row[3:]] for row in invalid]])

    def test_ports(self):
        from effects import factor,expand
        lifted=[]
        self.machine.lift(*self.inputs['nested'],
                          lambda pc,word,row,op:lifted.append((row.copy(),op)))
        for row,kind in lifted:
            shape,values=factor(row,kind,{})
            self.assertEqual(expand(shape,values),row)
        stores=lifted[0][0]
        self.assertEqual(sum(op=='STORE' for op,_,_ in stores),2)
        self.assertEqual(sum(op=='LOAD' for op,_,_ in lifted[2][0]),2)
        self.assertNotEqual(factor(stores,None,{}),factor(stores[::-1],None,{}))
        # Renaming disjoint registers changes the binding alone. A write
        # overlapping a source slice changes the transformation itself.
        def copy(n):
            return factor([('COPY',('register',n,4),(('register',0,8),))],None,{})
        self.assertEqual(copy(8)[0],copy(16)[0])
        self.assertNotEqual(copy(8)[1],copy(16)[1])
        self.assertNotEqual(copy(4)[0],copy(8)[0])
        def external(n):
            return factor([('CALLOTHER',None,('opaque',('register',n,8)))],None,{})
        self.assertNotEqual(external(0),external(8))

    def test_barriers_at_join(self):
        # No dependency on the result of the system instruction is
        # necessary. Its platform effects can change the current frame.
        for key in ('external','escape'):
            body,start,transfers,operands=self.inputs[key]
            proof=self.cases[key]
            joined={}
            class Recorder:
                def instance(self,kind,coord,claim,basis,env,premises=()):
                    joined[kind]=premises
            system=[[0,None,'hvc']] if key=='external' else []
            region=dict(start=start,words=len(body)//WORD,continuity=proof,
                        returns=[[i,operands[start+i*WORD]] for i,*_ in proof['returns']],
                        accesses=[[i,None] for i,op in enumerate(CASES[key]) if op in (SAVE,RESTORE)],system=system,code='test')
            image=dict(machine=self.machine.profile,regions=[region],control='test',launches=[],mappings=[])
            relationships('test',image,transfers,set(),Recorder(),lambda *args:None,'test')
            target=('exception or system effect',('test',start)) if system else ('indirect targets',('test',next(pc for pc,(op,_) in transfers.items() if op=='blr')))
            self.assertIn(target,joined['relative return'])

    def test_nonreturning(self):
        code,start,transfers,ops=self.inputs['terminal']
        self.assertFalse(self.cases['terminal']['returns'][0][1])
        sink=start+len(code)-WORD
        no_return=closed_calls(transfers,[])
        self.assertEqual(no_return,{start+WORD})
        self.assertTrue(self.machine.solve(code[:-WORD],start,transfers,ops,no_return)['returns'][0][1])
        for effect in ('ret','br','blr','brk'):
            self.assertFalse(closed_calls({**transfers,sink:(effect,None)},[]))
        self.assertFalse(closed_calls(transfers,[sink]))
        # A nested return may escape even when the next instruction loops.
        graph={0:('bl',8),4:('ret',None),8:('bl',16),12:('b',12),16:('ret',None)}
        self.assertFalse(closed_calls(graph,[]))
        graph[8]=('blr',None)
        self.assertFalse(closed_calls(graph,[]))

    def test_linker_resumption(self):
        code,start,transfers,ops=self.inputs['dead']
        destination=start+len(code)-WORD
        foreign={**transfers,start+len(code):('b',destination)}
        probe=self.machine.solve(code,start,foreign,ops,set())
        self.assertEqual(probe['returns'][0][1:3],[False,False])

    def test_oracle_disagreement(self):
        code,start,transfers,ops=self.inputs['wrong']
        with self.assertRaises(ValueError):
            self.machine.solve(code,start,transfers,{start:'ret'},set())
        with self.assertRaises(ValueError):
            self.machine.solve(code,start,{},ops,set())


if __name__=='__main__':
    unittest.main()
