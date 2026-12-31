"""Independent assembler challenges to linked continuation analysis."""
from pathlib import Path
import re
import struct
import subprocess
from tempfile import TemporaryDirectory
import unittest

from control import WORD, transfer, closed_calls
from demand import project as demand_plan
from instructions import decode, output
from transfer_law import Machine, forget, meet, relationships

# Assemble all cases together. Even byte-sized overlaps with a saved
# continuation invalidate it. Test both sides of the exact interval.
SAVE = 'stp x29,x30,[sp,#-16]!'
RESTORE = 'ldp x29,x30,[sp],#16'
CASES = {
    'identity':['ret'],
    'entry_read':['mov x2,x1','add x2,x2,#8','ldp x3,x4,[x2]','str x4,[x1,#8]','ret'],
    'entry_swap':['cbz x0,1f','mov x1,x3','1: ldr x0,[x1]','ret'],
    'entry_partial':['mov w1,w0','str x0,[x1]','ret'],
    'entry_return':['bl .','str x0,[x1]','ret'],
    'entry_load':['ldr x1,[x0]','str x0,[x1]','ret'],
    'entry_loop':['1: ldr x2,[x1],#8','cbnz x2,1b','ret'],
    'entry_negative':['sub x2,x1,#8','str x0,[x2]','ret'],
    'entry_branch':['cbz x0,1f','mov x2,x1','b 2f','1: mov x2,x1','2: str x0,[x2]','ret'],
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
    'fallthrough':['cbz x0,1f','ret','1: nop'],
    'fallthrough_call':['cbz x0,1f','ret','1: bl .'],
    'expose':[SAVE,'add x0,sp,#8','bl 7f',RESTORE,'ret'],
    'use_exposed':['7: str xzr,[x0]','str xzr,[x0,#16]','ret'],
    'via_tail':['b 8f'],
    'passing':['b 9f'],
    'wrapper':['9: b 10f'],
    'unknown':['10: ldr x0,[x1]','str x2,[x0]','ret'],
    'to_cache':['b 11f'],
    'clear':['11: dc zva,x0','ret'],
    'tail_child':['8: str x0,[sp,#-32]!','add sp,sp,#32','ret'],
    'outer':[SAVE,'bl 3f',RESTORE,'ret'],
    'middle':['3: '+SAVE,'bl 4f',RESTORE,'ret'],
    'innermost':['4: strb w0,[sp,#24]','ret'],
    'intermediate':['add sp,sp,#64','stur xzr,[sp,#-16]','sub sp,sp,#64','ret'],
    'spilled':['str x0,[sp,#-16]!','ldr x1,[sp],#16','strb w2,[x1]','ret'],
    'two_paths':['cbz x0,1f','add x1,sp,#8','b 2f','1: add x1,sp,#16','2: str x0,[x1]','ret'],
    'cache':['dc zva,x0','ret'],
    'ordered_slot':[SAVE,'dmb sy','clrex','dsb ishst','isb','bl .',RESTORE,'ret'],
    'opaque_slot':[SAVE,'dc zva,x0','bl .',RESTORE,'ret'],
    'ordered_reload':[SAVE,'mov x1,sp','stur x1,[sp,#-16]','ldur x1,[sp,#-16]',
                      'mov sp,x1','dmb sy','bl .',RESTORE,'ret'],
    'events':['dmb sy','dsb ishst','isb','clrex','dmb sy','ret'],
    'guarded':['dc zva,x0','msr SPSel,#0','msr FPCR,x0','msr DAIFClr,#2','wfi','hvc #0',
               'isb #1','ssbb','pssbb','ret x1'],
    'atomic_unknown':[SAVE,'add x1,sp,x0','stxr w0,x2,[x1]',RESTORE,'ret'],
    'escape':[SAVE,'add x0,sp,#8','blr x1',RESTORE,'ret'],
}
for label,key,body in [('5','unknown_store',['strb w2,[x0]','ret']),('6','no_store',['ret'])]:
    CASES['reload_'+key]=[SAVE,'mov x1,sp','stur x1,[sp,#-16]','strb w2,[x0]',
                          'ldur x1,[sp,#-16]','mov sp,x1',f'bl {label}f',RESTORE,'ret']
    CASES[key]=[label+': '+body[0],*body[1:]]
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

    def test_incoming_address_dependencies(self):
        from demand import project
        from transfer_law import location
        reg=list(location(self.machine.decoder.registers['x1']))
        demand=lambda key:project(self.cases['entry_'+key])
        self.assertEqual(demand('read'),dict(spans=[
            ['LOAD',reg,'8','24'],['STORE',reg,'8','16']],operands=[]))
        self.assertEqual(demand('negative')['spans'],[['STORE',reg,'-8','0']])
        self.assertEqual(demand('branch')['spans'],[['STORE',reg,'0','8']])
        for key in ('swap','partial','return','loop'):
            self.assertEqual(demand(key)['spans'],[],key)
            self.assertEqual(len(demand(key)['operands']),1,key)
        self.assertEqual(len(demand('load')['operands']),1)
        self.assertEqual(demand('load')['operands'][0][2],'STORE')
        # A foreign continuation may bypass the register definition.
        code,start,branches,ops=self.inputs['entry_read']
        proof=self.machine.solve(code,start,{**branches,start-WORD:('b',start+2*WORD)},ops,set())
        self.assertFalse(proof['addresses'])

    def test_handoff(self):
        from demand import project, constraints
        from copy import deepcopy
        frames,regions=self.frames('expose','use_exposed','via_tail','tail_child')
        for r in regions:
            r['demand']=project(r['continuity'])
        src,child,tail,end=regions
        sp=self.machine.profile['ports'][0]
        def bounds(items):
            return constraints(items,frames.transfers,self.machine.profile['ports'])
        plans=bounds(regions)
        # x0 is &savedLR. The additional store reaches above entry SP.
        # Both stores remain live exclusion demands at the called site.
        self.assertTrue(frames.pending[child['start']])
        self.assertEqual(plans[src['start']]['closure'],[[sp,['-16','16']]])
        self.assertEqual(plans[tail['start']]['closure'],[[sp,['-32','0']]])
        unknown=deepcopy(regions)
        unknown[0]['continuity']['outgoing'][0][-1]=[
            row for row in unknown[0]['continuity']['outgoing'][0][-1] if row[0]==sp]
        self.assertTrue(bounds(unknown)[src['start']]['pending'])
        unknown[2]['continuity']['outgoing'].clear()
        with self.assertRaises(ValueError):
            bounds(unknown)

    def test_transitive_pending(self):
        from demand import constraints
        frames,regions=self.frames('passing','wrapper','unknown','to_cache','clear')
        plans=constraints(regions,frames.transfers,self.machine.profile['ports'])
        self.assertTrue(all(plans[r['start']]['unresolved'] for r in regions))
        # The unknown store has no direct branch to discharge. Its
        # ancestors still need an execution-time operand and a grant.
        self.assertTrue(regions[2]['demand']['operands'])
        self.assertFalse(plans[regions[0]['start']]['pending'])
        self.assertTrue(plans[regions[-1]['start']]['opaque'])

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
            def instance(self,kind,coord,claim,basis,env,premises=(),*,under=()):
                calls[kind]=premises
        region=dict(retirements=[],start=start,words=len(body)//WORD,continuity=self.cases['dynamic'],demand=demand_plan(self.cases['dynamic']),
                    returns=[[i,operands[start+i*WORD]] for i,*_ in self.cases['dynamic']['returns']],
                    accesses=[],system=[],code='test',effects={'uses':{}})
        image=dict(machine=self.machine.profile,regions=[region],control='test',launches=[],mappings=[])
        relationships('test',image,transfers,set(),Recorder(),lambda *args:None,'test')
        self.assertIn(('indirect targets',('test',site)),calls['relative return'])
        self.assertIn(('entry and exception authority','test'),calls['return target'])

    def test_separation(self):
        from transfer_law import separated_family
        from families import Conditional
        apply=separated_family(self.machine.width)
        def uses(key):
            return [item for item in self.cases[key]['conditions'] if item[1] in ('save','reload','alias')]
        direct=['owner','code',uses('nested')]
        owner=('image',0)
        self.assertEqual(apply((owner,direct)),direct)
        indirect=['owner','code',uses('variable')]
        self.assertEqual(apply((owner,indirect)),Conditional(indirect,(('live write exclusion',owner),)))
        invalid=uses('nested')
        with self.assertRaises(ValueError):
            apply((owner,['owner','code',[row for row in invalid if row[1]!='save']]))
        with self.assertRaises(ValueError):
            apply((owner,['owner','code',[row if row[1]!='save' else
                 [*row[:2],row[2]+1,*row[3:]] for row in invalid]]))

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
                def instance(self,kind,coord,claim,basis,env,premises=(),*,under=()):
                    joined[kind]=premises
            system=[[0,None,'hvc']] if key=='external' else []
            region=dict(retirements=[],start=start,words=len(body)//WORD,continuity=proof,demand=demand_plan(proof),
                        returns=[[i,operands[start+i*WORD]] for i,*_ in proof['returns']],
                        accesses=[[i,None] for i,op in enumerate(CASES[key]) if op in (SAVE,RESTORE)],system=system,code='test',
                        effects={'uses':{'external':1} if system else {'STORE':2,'STORE bytes':16,'LOAD':2,'LOAD bytes':16}})
            image=dict(machine=self.machine.profile,regions=[region],control='test',launches=[],mappings=[])
            relationships('test',image,transfers,set(),Recorder(),lambda *args:None,'test')
            target=('exception or system effect',('test',start)) if system else ('indirect targets',('test',next(pc for pc,(op,_) in transfers.items() if op=='blr')))
            self.assertIn(target,joined['relative return'])

    def frames(self,*keys):
        from authority import Frames
        from collections import Counter
        regions=[]
        edges={}
        for key in keys:
            body,address,transfers,operands=self.inputs[key]
            edges.update(transfers)
            proof=self.cases[key]
            counts=Counter()
            for _,_,name,n,_ in proof['footprint']:
                if name in ('LOAD','STORE'):
                    counts[name]+=1
                    counts[name+' bytes']+=n
            counts['external']=sum(row[2]=='CALLOTHER' for row in proof['footprint'])
            regions.append(dict(retirements=[],start=address,words=len(body)//WORD,code=key,
                continuity=proof,demand=demand_plan(proof),effects=dict(uses=counts),accesses=[],system=[]))
        return Frames('guest',regions,edges,self.machine.width),regions

    def test_reloaded_call_placement(self):
        from authority import callee_family
        from families import OPEN
        for name in ('unknown_store','no_store'):
            frames,(caller,target)=self.frames('reload_'+name,name)
            start=caller['start']
            proof=caller['continuity']
            uses=[[start+i*WORD,kind,*args] for i,kind,*args in proof['conditions'] if kind=='callee']
            self.assertTrue(any(len(use)>3 for use in uses))
            self.assertTrue(all(frame is not None and frames.offsets[pc] is None
                                for pc,_,frame,*slot in uses))
            self.assertEqual(frames.effects[target['start']][0],())
            self.assertEqual(frames.pending[target['start']],name=='unknown_store')
            results=[]
            class Probe:
                def instance(_,kind,owner,claim,basis,env,premises):
                    results.append(callee_family(basis)(env))
            # Even granting every other premise cannot recover a coordinate
            # erased by a load. Neither the call nor a child exclusion can
            # certify the conditional frame on which it would itself depend.
            for use in uses:
                frames.resolve(('guest',start),['binding',name,[use]],Probe(),[])
            self.assertEqual(results,[OPEN]*len(uses))
            self.assertFalse(frames.guards)

    def test_import_guards(self):
        from import_sail import MODEL,source,function,selected_path
        text=source(MODEL,'aarch64.sail')
        root='system_barriers'
        body=function(text,root+'_decode')
        with self.assertRaises(ValueError):
            selected_path(text,root,body.replace('__PostDecode();','CheckFeature();\n    __PostDecode();'))
        with self.assertRaises(ValueError):
            selected_path(text,root,body.replace('domain, op, types','types, op, domain'))
        with self.assertRaises(ValueError):
            selected_path(text,root,body.replace('__PostDecode();',''))
        with self.assertRaises(ValueError):
            selected_path(text.replace('function system_barriers (domain, op, types) = {',
                                       'function system_barriers (domain, op, types) = {\n    Trap();'),root,body)

    def test_effect_local_placement(self):
        for key in ('ordered_slot','opaque_slot','ordered_reload'):
            proof=self.cases[key]
            call,=[r for r in proof['footprint'] if r[2]=='CALL']
            if key=='ordered_slot':
                self.assertEqual(call[-1],str(-2*self.machine.width))
                # Observation locality does not discard an ordered effect.
                observed=[i for i,_,op,*_ in proof['footprint'] if op=='CALLOTHER']
                self.assertEqual(sorted(i for i,op,*_ in proof['conditions'] if op=='external'),observed)
            else:
                self.assertIsNone(call[-1])

    def test_retirement_alphabet(self):
        from retirement import WORDS,validate_row,project,entry_guards
        from import_sail import verify
        from families import OPEN,system_family
        verify()
        for word,law in WORDS.items():
            with self.subTest(op=law['instruction']):
                rows,_=self.machine.lift(struct.pack('<I',word),0,{},{})
                witness=system_family(word)((0,WORD,0,word,law['instruction']))
                self.assertIsNot(witness,OPEN)
                self.assertEqual(witness[-1],law)
                with self.assertRaises(ValueError):
                    validate_row(word,[*rows[0],('COPY',self.machine.sp,(self.machine.link,))])
                if law['event']:
                    with self.assertRaises(ValueError):
                        validate_row(word,[])
                if law['ports']:
                    ops=rows[0].copy()
                    k,out,(name,first,*rest)=ops[-1]
                    ops[-1]=k,out,(name,('const',first[1]^1,first[2]),*rest)
                    with self.assertRaises(ValueError):
                        validate_row(word,ops)
        body,_,_,_=self.inputs['guarded']
        with decode() as disassemble:
            for (word,),text in zip(struct.iter_unpack('<I',body),disassemble(body,0),strict=True):
                self.assertNotIn(word,WORDS,text)
                if word >> 24 in (0xd4,0xd5):
                    self.assertIs(system_family(word)((0,WORD,0,word,text)),OPEN)
        body,start,_,_=self.inputs['events']
        with decode() as disassemble:
            sites=[[i,w,text] for i,((w,),text) in enumerate(zip(struct.iter_unpack('<I',body),
                   disassemble(body,start),strict=True)) if w in WORDS]
        proof=self.cases['events']
        with self.assertRaises(ValueError):
            project(sites[1:],proof)
        events=project(sites,proof)
        self.assertEqual([row[4][0] for row in events],
            ['DataMemoryBarrier','DataSynchronizationBarrier','InstructionSynchronizationBarrier',
             'ClearExclusiveLocal','DataMemoryBarrier'])
        self.assertNotEqual(events[0][4],events[1][4])
        self.assertEqual(events[0][4],events[-1][4])
        self.assertTrue(events[-2][-1])
        gate,uses=entry_guards([dict(start=start,system=sites)])
        self.assertEqual(gate['requires'],'BranchTargetCheck')
        self.assertEqual(len(uses),len(sites))
        with self.assertRaises(ValueError):
            project(sites[::-1],proof)

    def test_frame_does_not_erase_events(self):
        from retirement import WORDS,frame_basis,external_family
        from families import OPEN,Conditional
        member=next(w for w,r in WORDS.items() if r['instruction']=='isb')
        law=WORDS[member]
        region=dict(start=WORD,retirements=[[0,1,member,law['clause'],law['event'],[]]])
        demands=[[WORD,'external',law['event'][0]]]
        key=frame_basis(region,demands)
        claim=['binding','body',demands]
        self.assertEqual(external_family(key)(['guest',claim]),
            Conditional(claim,(('exception or system effect',('guest',WORD)),)))
        opaque=[*demands,[2*WORD,'external','WaitForInterrupt']]
        self.assertIs(external_family(frame_basis(region,opaque))(
            ['guest',['binding','body',opaque]]),OPEN)
        with self.assertRaises(ValueError):
            frame_basis(region,[[WORD,'external','WaitForInterrupt']])

    def test_nested_protection(self):
        from authority import callee_family
        from families import OPEN
        frames,regions=self.frames('outer','middle','innermost','nested','cache','fallthrough','fallthrough_call')
        outer,middle,leaf,recursive,cache,fallthrough,terminal=regions
        for r in (fallthrough,terminal):
            self.assertNotIn(r['start'],frames.effects)
        self.assertNotIn(recursive['start'],frames.effects)
        self.assertNotIn(cache['start'],frames.effects)
        self.assertIn((8,1),frames.effects[middle['start']][0])
        guard=('indirect targets',('guest',outer['start']))
        class Probe:
            def instance(_,kind,owner,claim,basis,env,premises):
                self.assertIn(('entry and exception authority','guest'),premises)
                self.assertIn(('memory authority',owner),premises)
                self.assertIn(guard,premises)
                reached[owner]=callee_family(basis)(env)
        reached={}
        for r in (outer,middle):
            origin=r['start']
            uses=[[origin+i*WORD,name,*args] for i,name,*args in r['continuity']['conditions']
                  if name=='callee']
            frames.resolve(('guest',origin),['binding',r['code'],uses],Probe(),[guard])
        self.assertIs(reached['guest',outer['start']],OPEN)
        self.assertIsNot(reached['guest',middle['start']],OPEN)

    def test_unresolved_writer_is_not_an_ownership_grant(self):
        from authority import Frames,callee_family,coordinates
        from families import Conditional
        from copy import deepcopy
        body,start,branches,_=self.inputs['spilled']
        proof=self.cases['spilled']
        target=dict(retirements=[],start=start,words=len(body)//WORD,code='spill',continuity=proof,demand=demand_plan(proof),
                    effects={'uses':{'LOAD':1,'LOAD bytes':8,'STORE':2,'STORE bytes':9}},
                    accesses=[],system=[])
        # A known destination register does not grant authority over the
        # pointer reloaded there. Keep the opaque target explicitly live.
        model=Frames('image',[target],branches,self.machine.width)
        self.assertTrue(model.pending[start])
        writes,_=model.effects[start]
        claim=['binding','caller',[[0,'callee',-16,-8,8]]]
        result=callee_family(self.machine.modulus)(['image',claim,[(start,-16,writes,True)]])
        self.assertEqual(result,Conditional(claim,(('live write exclusion',('image',start)),)))
        opaque=deepcopy(self.cases['cache'])
        self.assertTrue(any(item[2]=='CALLOTHER' for item in opaque['footprint']))
        with self.assertRaises(ValueError):
            coordinates(dict(words=len(CASES['cache']),continuity=opaque,effects={'uses':{}}),
                        self.machine.width)
        opaque['footprint'].clear()
        with self.assertRaises(ValueError):
            coordinates(dict(words=len(CASES['cache']),continuity=opaque,effects={'uses':{'external':1}}),
                        self.machine.width)

    def test_effect_coordinates(self):
        def writes(key):
            return [(i,size,at) for i,m,op,size,at in self.cases[key]['footprint'] if op=='STORE']
        self.assertEqual(writes('intermediate'),[(1,8,'48')])
        self.assertEqual(writes('spilled'),[(0,8,'-16'),(2,1,None)])
        self.assertEqual(writes('two_paths'),[(4,8,None)])
        self.assertEqual(writes('nested'),[(0,8,'-16'),(0,8,'-8')])
        self.assertEqual(writes('nonaffine')[-1],(2,1,None))
        self.assertTrue(self.cases['intermediate']['returns'][0][2])
        self.assertTrue(any(c[1]=='external' for c in self.cases['cache']['conditions']))

    def test_modular_intervals(self):
        from authority import combine, overlap
        from itertools import product
        for modulus in range(1,9):
            spans={(a,n):{(a+j)%modulus for j in range(n)}
                   for a in range(modulus) for n in range(1,modulus+1)}
            for first,second in product(spans,repeat=2):
                actual=combine([first,second],modulus)
                self.assertEqual(set().union(*(spans[item] for item in actual)),spans[first]|spans[second])
                self.assertEqual(overlap(*first,*second,modulus),bool(spans[first]&spans[second]))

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
