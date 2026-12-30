"""Check direct interrupt effects in the linked decoder's synchronous wait.

Walk both edges of unresolved predicates. Track only the grant, claimed
line and device completion data. Lookup arithmetic, stack safety and the
non-returning panic ABI remain separate trust obligations.
"""
from hashlib import sha256
from pathlib import Path
import json
import re
import struct
import subprocess
import sys

from instructions import decode
from processor import PROFILE, symbols


def require(ok, reason):
    if not ok:
        raise ValueError('interrupt dispatch: '+reason)


def paths(ops, entry, calls, aborts, spec):
    private = spec['irq']['privateLines']
    registers = spec['transport']['registers']
    completed = spec['transport']['events']['completed']
    # Track aliases by architectural register number, so W writes also
    # invalidate X aliases. Each state is at an instruction boundary.
    seen, terminals, sites = set(), set(), set()
    work = [(entry, ((0,'address'),(1,'wanted')), None, None, None, None)]
    while work:
        state = work.pop()
        if state in seen:
            continue
        seen.add(state)
        pc, bindings, same, shared, condition, phase = state
        regs = dict(bindings)
        require(pc in ops,'outside dispatcher')
        line = ops[pc]
        op, *args = line.replace(',',' ').split()
        def index(arg):
            return int(arg[1:]) if re.fullmatch('[xw][0-9]+',arg) else None
        def value(arg):
            return regs.get(index(arg))
        def goto(target, match=same, device=shared, pending=phase):
            work.append((target,tuple(sorted(regs.items())),match,device,condition,pending))
        if op in ('b','bl','cbz','cbnz','tbz','tbnz') or op.startswith('b.'):
            target = pc+int(args[-1][1:],0)
            if target in aborts:
                require(op in ('b','bl'),'conditional external panic')
                continue
            if target in calls:
                name=calls[target]
                sites.add(pc)
                require(op in ('b','bl'),'invalid physical call')
                if name=='claim':
                    require(phase is None and op=='bl','unsettled claim')
                    regs={i:v for i,v in regs.items() if 19<=i<=28}
                    regs[0]='line'
                    condition=None
                    goto(pc+4,None,None,'claimed')
                else:
                    require(value('x0')=='line','retiring another line')
                    require(same is not None and shared is not None,'unknown source')
                    require(phase==('ack' if shared else 'claimed'),'unacknowledged source')
                    require(shared or same,'foreign private claim')
                    require((op=='b')==same,'wrong settlement')
                    terminals.add((same,shared))
                    if not same:
                        regs={i:v for i,v in regs.items() if 19<=i<=28}
                        condition=None
                        goto(pc+4,None,None,None)
                continue
            require(op!='bl','unknown call')
            if op=='b':
                goto(target)
                continue
            if condition=='match' and op in ('b.eq','b.ne'):
                goto(target,op=='b.eq')
                goto(pc+4,op!='b.eq')
            elif condition=='private' and op in ('b.lo','b.hs'):
                goto(target,same,op=='b.hs')
                goto(pc+4,same,op!='b.hs')
            elif op=='b.hs' and isinstance(condition,tuple) and condition[0]=='ordinal':
                goto(target)
                regs[condition[1]]='bounded'
                goto(pc+4)
            elif op=='tbz' and value(args[0])=='membership' and args[1]=='#0':
                goto(target)
                goto(pc+4,same,shared,'owned')
            elif condition=='valid' and op in ('b.eq','b.ne'):
                require(phase=='loaded','status check without status')
                goto(target,same,shared,'valid' if op=='b.eq' else 'invalid')
                goto(pc+4,same,shared,'invalid' if op=='b.eq' else 'valid')
            else:
                goto(target)
                goto(pc+4)
            continue
        require(op in ('adrp','adr','add','sub','mov','cinc','lsr','lsl','orr','madd',
                       'ldp','ldr','ldrb','ldar','str','strb','stp','nop','cmp','ands'),
                'unsupported instruction '+op)
        if op=='cmp':
            condition=None
            if same is False and shared and value(args[1])=='limit':
                condition=('ordinal',index(args[0]))
            if {value(arg) for arg in args}=={'wanted','line'}:
                condition='match'
            if value(args[0])=='line' and args[1]=='#'+str(private):
                condition='private'
        elif op.startswith('st'):
            if '[sp' not in line:
                require(op=='str' and phase=='valid' and value(args[0])=='status'
                        and args[0].startswith('w') and value(args[1][1:])=='source'
                        and args[2:]==['#'+str(registers['ack'])+']'],'invalid device store')
                phase='ack'
        elif op!='nop':
            result=None
            if op=='mov':
                result=value(args[1])
                if args[0].startswith('w'):
                    require(result not in ('address','source'),'narrowed pointer')
            if op=='ldr' and args[0].startswith('x') and '[sp' not in line:
                result='limit'
            if op=='ldar':
                result='acquired'
            if op=='lsr' and value(args[1])=='acquired' and value(args[2])=='bounded':
                result='membership'
            if op=='ands':
                require(value(args[1])=='status' and args[1].startswith('w')
                        and int(args[2][1:],0)==(~completed & 0xffffffff),'wrong status mask')
                condition='valid'
            if op=='ldr' and args[0].startswith('w') and '[sp' not in line:
                require(shared and same is not None and phase==('claimed' if same else 'owned') and
                        args[2:]==['#'+str(registers['interrupt'])+']'],'unbound status read')
                base=index(args[1][1:])
                require(base is not None and (regs.get(base)=='address')==same,'wrong source')
                regs[base]='source'
                phase='loaded'
                result='status'
            for arg in args[:2 if op=='ldp' else 1]:
                reg=index(arg)
                require(reg is not None,'unknown destination')
                regs.pop(reg,None)
                if result is not None:
                    regs[reg]=result
            if line.endswith(']!') and '[sp' not in line:
                regs.pop(index(args[1][1:]),None)
        goto(pc+4,same,shared,phase)
    require(terminals=={(True,False),(True,True),(False,True)},'missing completion class')
    require({pc for pc,*_ in seen}==set(ops),'unaccounted instruction')
    return sites


def audit(image):
    data=image.read_bytes()
    _,functions,text,_=symbols(data)
    calls={functions['prism_'+key][0]:key for key in ('claim','complete')}
    symbols_out=subprocess.check_output(['nm','-nSC',image],text=True).splitlines()
    dispatcher, = (s for s in symbols_out if s.endswith('::irq::domain::wait'))
    start,length,*_=dispatcher.split()
    start,size=int(start,16),int(length,16)
    aborts={int(s.split()[0],16) for s in symbols_out
            if re.search(r' core::(panicking::(assert_failed|panic)|result::unwrap_failed)',s)}
    origin=text[3]
    code=data[text[4]:text[4]+text[5]]
    body=code[start-origin:start-origin+size]
    with decode() as disassemble:
        ops={start+4*i:op for i,op in enumerate(disassemble(body,start))}
    sites=paths(ops,start,calls,aborts,PROFILE)
    # Independently decode all immediate B/BL displacements across .text.
    direct=set()
    for i,(word,) in enumerate(struct.iter_unpack('<I',code)):
        if word>>26 not in (0b000101,0b100101):
            continue
        addr=origin+4*i
        offset=(word & ((1<<26)-1))
        if offset>>25:
            offset-=1<<26
        if addr+4*offset in calls:
            direct.add(addr)
    require(sites==direct,'physical call outside grant domain')
    tested=set(sites)
    for pc,line in ops.items():
        op,*args=line.split()
        if op in ('ands','b.lo','b.hs','tbz') or (op in ('str','ldr') and args[0].startswith('w') and '[sp' not in line):
            tested.add(pc)
    # Replace each effect with the architectural NOP, then disassemble
    # again. Mutate only the local instruction slice, never the guest.
    with decode() as disassemble:
        for pc in tested:
            changed=bytearray(body)
            struct.pack_into('<I',changed,pc-start,0xd503201f)
            trial={start+4*i:op for i,op in enumerate(disassemble(bytes(changed),start))}
            require(trial[pc]=='nop','failed mutation')
            try:
                paths(trial,start,calls,aborts,PROFILE)
            except ValueError:
                continue
            raise ValueError(('accepted missing interrupt effect',ops[pc]))
    return dict(firmware=sha256(data).hexdigest(),address=start,instructions=len(ops),
                body=sha256(body).hexdigest(),calls=sorted(sites),refused=sorted(tested))


if __name__=='__main__':
    print(json.dumps(audit(Path('image/kernel.elf')),indent=2))
