"""Falsify authority, operand, control and successor claims independently."""
from copy import deepcopy
from pathlib import Path
import sys
import unittest
from completion import audit_control,load
from families import address
from register_laws import candidate,compose,domain,equation,kernel,registers,validate
from series import current
from transfer_law import Machine,location
from control import WORD
from instructions import decode


class RegisterProofs(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder=Path(sys.argv[1]) if len(sys.argv)>1 else current()
        cls.programs=load(cls.folder/'completion.json')['programs']
        cls.machine=Machine()
        cls.layout=registers(cls.machine)

    def test_coverage(self):
        for name,b in self.programs.items():
            graph,receipt=((load(self.folder/'control.json'),load(self.folder/'processor.json'))
                           if name=='provider' else b['evidence'])
            _,edges,sinks=audit_control(b,graph,receipt)
            accepted=validate(b,edges,sinks)
            self.assertEqual(sorted(accepted),b['updates'])
            expected=[r['start'] for r in b['regions'] if candidate(r)]
            self.assertEqual([r[0] for r in b['registers']],expected)
            for start,(_,steps,code,effects,frame) in accepted.items():
                region,=[r for r in b['regions'] if r['start']==start]
                self.assertEqual(len(steps),region['words'])
                self.assertEqual([code,effects,frame],
                                 [region['code'],region['effects'],address(region['continuity'])])
            if not accepted:
                continue
            key=next(iter(accepted))
            for field in ('body','terms','exit','effect','omission','overlap'):
                damaged=dict(b,machine=deepcopy(b['machine']),registers=deepcopy(b['registers']),
                             regions=[deepcopy(r) if r['start']==key else r for r in b['regions']])
                entry,=[r for r in damaged['registers'] if r[0]==key]
                owner,=[r for r in damaged['regions'] if r['start']==key]
                if field=='body':
                    entry[1]=(int(entry[1],16)^1).to_bytes(len(entry[1])//2,'big').hex()
                elif field=='terms':
                    entry[2][0]=damaged['transformations']['terms']
                elif field=='exit':
                    owner['continuity']['visited']+=1
                elif field=='effect':
                    owner['effects']['bindings']=address(owner['code'])
                elif field=='omission':
                    damaged['registers'].remove(entry)
                else:
                    damaged['machine']['ports'][0]=damaged['machine']['ports'][1]
                with self.assertRaises(ValueError,msg=(name,field)):
                    validate(damaged,edges,sinks)

    def test_linked_successors(self):
        """Change one successor premise at a time, downstream of all digests."""
        machine=self.machine
        def check(start,asm,steps,laws,frame):
            term=compose(machine,start,asm,steps,laws,frame)
            kernel(laws,machine.width*8,{address(term):term})

        with decode() as disassemble:
            for name,binary in self.programs.items():
                graph,receipt=((load(self.folder/'control.json'),load(self.folder/'processor.json'))
                               if name=='provider' else binary['evidence'])
                _,edges,_=audit_control(binary,graph,receipt)
                tested=[]
                for start,text,_ in binary['registers']:
                    if start not in binary['updates']:
                        continue
                    region,=[r for r in binary['regions'] if r['start']==start]
                    frame=region['continuity']
                    body=bytes.fromhex(text)
                    asm=list(disassemble(body,start))
                    operands={start+i*WORD:op for i,op in enumerate(asm) if op=='ret'}
                    laws={}
                    steps=[]
                    def observe(pc,word,row,kind):
                        law,binding=equation(machine,self.layout,pc,asm[len(steps)],row)
                        label=address(law)
                        laws[label]=law
                        steps.append((label,binding))
                    machine.lift(body,start,edges,operands,observe)
                    check(start,asm,steps,laws,frame)
                    for index,line in enumerate(asm):
                        op,_,args=line.partition('\t')
                        bad=asm.copy()
                        altered=deepcopy(frame)
                        if op=='ret':
                            altered['returns'][0][1]=False
                        elif op=='b':
                            altered['outgoing'][0][2]+=WORD
                        elif op=='adrp' or op=='mov' and args.startswith('w'):
                            prefix,value=line.rsplit('#',1)
                            # Change one page bit for ADRP or one data bit for Wd.
                            bad[index]=prefix+'#'+str(int(value,0)^(1<<12 if op=='adrp' else 1))
                        else:
                            continue
                        with self.subTest(program=name,start=start,index=index):
                            with self.assertRaises(ValueError) as refusal:
                                check(start,bad,steps,laws,altered)
                            reason=str(refusal.exception)
                            if op=='ret':
                                self.assertIn('unproved return frame',reason)
                            else:
                                self.assertIn('Lean rejected',reason)
                                self.assertIn('unsolved goals',reason)
                        if op in ('b','ret'):
                            tested.append(start)
                self.assertEqual(tested,binary['updates'])

    def test_transfer_domain(self):
        machine=self.machine
        lines=['mov\tx0, x1','mov\tx1, x2','ret']
        edges={2*WORD:('ret',None)}
        self.assertTrue(domain(lines,0,edges,self.layout,machine))
        self.assertFalse(domain(lines,0,{**edges,3*WORD:('b',WORD)},self.layout,machine))
        for op in ('mov\tv0.16b, v1.16b','mov\tw2, #-1','add\tsp, sp, #8',
                   'mov\tx30, x9','add\tx1, x2, x3, lsl #2'):
            self.assertFalse(domain([op,*lines[1:]],0,edges,self.layout,machine))
        self.assertFalse(domain(['b\t#0'],0,{0:('b',0)},self.layout,machine))

    def test_independent_equations(self):
        m=self.machine
        x,y,z=[location(m.decoder.registers[k]) for k in ('x0','x1','x2')]
        line='mov\tx0, x1'
        def update(dest=x,src=y):
            return equation(m,self.layout,0,line,[('COPY',dest,(src,))])
        with self.assertRaises(ValueError):
            update(y)
        with self.assertRaises(ValueError):
            update(src=location(m.decoder.registers['w1']))
        wrong,_=update(src=z)
        with self.assertRaisesRegex(ValueError,'Lean rejected'):
            kernel({address(wrong):wrong},m.width*8,{})
        # A correct isolated assignment cannot justify a false composed
        # outgoing relationship or a changed PC displacement.
        branch='b\t#8'
        goal=WORD+2*WORD
        branch_row=[('BRANCH',None,(('ram',goal,m.width),))]
        action,binding=update()
        exit_rule,exit_binding=equation(m,self.layout,WORD,branch,branch_row)
        laws={address(rule):rule for rule in (action,exit_rule)}
        terms=[(address(action),binding),(address(exit_rule),exit_binding)]
        def check(target,source,text=branch):
            frame=dict(returns=[],outgoing=[[1,'b',target,[[x,source,'0']]]])
            proof=compose(m,0,[line,text],terms,laws,frame)
            kernel(laws,m.width*8,{address(proof):proof})
        check(goal,y)
        for args in ((goal+WORD,y),(goal,z),(goal,y,'b\t#4')):
            with self.assertRaisesRegex(ValueError,'Lean rejected'):
                check(*args)


if __name__=='__main__':
    unittest.main(argv=[sys.argv[0]])
