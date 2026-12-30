"""AArch64 MMIO observations independent of the transport compiler.

Verify local snapshot loops, table publication sites and the withdrawal
prefix. Walk the submission CFG with an abstract DMA visibility state.
Memory provenance and the non-returning panic ABI are trust assumptions.
"""
from hashlib import sha256
from pathlib import Path
import json
import re
import subprocess

from instructions import decode
from processor import PROFILE, symbols

wire=PROFILE['transport']['registers']


def require(ok,what):
    if not ok:
        raise ValueError('DMA audit: '+what)


def branch(pc,words):
    return pc+int(words[-1][1:],0)


def access(words,kind,offset):
    return (len(words)==4 and words[0]==kind and words[1].startswith('w')
            and words[2].startswith('[x') and words[3]=='#'+str(offset)+']')


def activation(code,dma):
    proof=set()
    fields=set()
    epochs=set()
    for pc,op in code.items():
        if access(op,'ldr',wire['generation']):
            epochs.add(pc)
        if not access(op,'ldr',wire['capacity']):
            continue
        first=pc-4
        optional=access(code[pc+8],'ldr',wire['segment'])
        last=pc+(12 if optional else 8)
        begin,end=code[first],code[last]
        require(access(begin,'ldr',wire['generation']) and access(end,'ldr',wire['generation'])
                and access(code[pc+4],'ldr',wire['capacity']+4),'incomplete capacity observation')
        require(all(code[p][2]==op[2] for p in range(first,last+1,4)),'configuration base changed')
        regs=[code[p][1] for p in range(first,last+1,4)]
        require(len(set(regs))==len(regs),'overwritten configuration field')
        cmp,loop=code[last+4],code[last+8]
        require(cmp[0]=='cmp' and set(cmp[1:])=={begin[1],end[1]}
                and loop[0]=='b.ne' and branch(last+8,loop)==first,'torn configuration')
        fields.add(optional)
        proof.update(range(first,last+12,4))
    require(fields=={False,True} and epochs<=proof,'missing snapshot path')
    # The driver must publish the entire split ring before QueueReady.
    ready,=[pc for pc,row in code.items() if access(row,'str',wire['ready'])]
    base=code[ready][2]
    free,=[pc for pc,row in code.items() if access(row,'ldr',wire['ready']) and row[2]==base]
    bound,=[pc for pc,row in code.items() if access(row,'ldr',wire['maximum']) and row[2]==base]
    barrier,=[pc for pc,row in code.items() if row[0]=='bl' and branch(pc,row)==dma]
    offsets=[wire['size']]+[wire[field]+part for field in ('descriptor','available','used') for part in (0,4)]
    writes=[]
    for offset in offsets:
        p,=[pc for pc,row in code.items() if access(row,'str',offset) and row[2]==base]
        writes.append(p)
    require(free<bound<writes[0]<min(writes[1:]) and max(writes)<barrier<ready,
            'unsafe ring publication')
    require(code[free+4][:2]==['cbnz',code[free][1]] and branch(free+4,code[free+4])>ready,
            'missing ready guard')
    proof.update([free,free+4,bound,*writes,barrier,ready])
    return proof


def withdrawal(code,dma,aborts):
    select,=[pc for pc,w in code.items() if access(w,'str',wire['select']) and w[1]=='wzr']
    stop,read,test=(code[select+i] for i in (4,8,12))
    require(access(stop,'str',wire['ready']) and stop[1]=='wzr' and access(read,'ldr',wire['ready'])
            and code[select][2]==stop[2]==read[2] and test[:2]==['cbnz',read[1]],'unconfirmed withdrawal')
    barrier,=[pc for pc,row in code.items() if row[0]=='bl' and branch(pc,row)==dma]
    require(select+12<barrier,'early barrier')
    for pc in range(min(code),barrier,4):
        if pc in (select,select+4,select+8,select+12):
            continue
        op=code[pc]
        require(op[0] in ('mov','sub','add','ldr','ldp','nop') or
                (op[0] in ('str','stp') and '[sp' in op),'effect before quiescence')
    pc=branch(select+12,test)
    while pc in code and code[pc][0] in ('adrp','adr','add','mov','nop'):
        pc+=4
    require(pc in code and code[pc][0]=='bl' and branch(pc,code[pc]) in aborts,
            'unconfirmed withdrawal can release memory')
    return {select,select+4,select+8,select+12,barrier}


def submission(code,dma,wait,aborts):
    work=[(min(code),'borrow')]
    seen=set()
    proof=set()
    phases=set()
    while work:
        pc,state=work.pop()
        if (pc,state) in seen:
            continue
        seen.add((pc,state))
        require(pc in code,'unresolved branch')
        op=code[pc]
        if op[0] in ('ret','blr','br'):
            raise ValueError('unresolved DMA return')
        if op[0] in ('bl','b'):
            target=branch(pc,op)
            if target in aborts:
                require(state!='interrupt','unfenced device observation')
                continue
            if target==dma:
                proof.add(pc)
                if op[0]=='b':
                    require(state in ('visible','notified'),'missing result barrier')
                    phases.add('return')
                    continue
                next_state={'borrow':'prepared','published':'ordered','interrupt':'cursor',
                            'sampled':'visible'}
                require(state in next_state,'unexpected DMA barrier')
                state=next_state[state]
                phases.add(state)
            elif target==wait:
                require(op[0]=='bl' and state in ('notified','visible'),'wait before notification')
                proof.add(pc)
                state='interrupt'
            else:
                require(op[0]=='b','unrecognized transfer call')
                work.append((target,state))
                continue
        elif op[0].startswith('b.') or op[0] in ('cbz','cbnz','tbz','tbnz'):
            work.append((branch(pc,op),state))
        elif access(op,'strh',2):
            require(state=='prepared','producer before descriptors')
            state='published'
            proof.add(pc)
        elif access(op,'str',wire['notify']):
            require(op[1]=='wzr' and state=='ordered','unpublished request')
            state='notified'
            proof.add(pc)
        elif state=='cursor' and op[0]=='ldr' and op[1].startswith('w') and op[2].startswith('[x'):
            state='sampled'
            proof.add(pc)
        work.append((pc+4,state))
    require(phases=={'prepared','ordered','cursor','visible','return'},'missing visibility phase')
    return proof


def audit(image):
    elf=image.read_bytes()
    _,functions,text,_=symbols(elf)
    dma=functions['prism_dma'][0]
    entries=subprocess.check_output(['nm','-nSC',image],text=True).splitlines()
    def symbol(suffix):
        row,=(line.split() for line in entries if line.endswith(suffix))
        return int(row[0],16),int(row[1],16)
    wait,_=symbol('::irq::domain::wait')
    aborts={int(row.split()[0],16) for row in entries if re.search(
        r' core::(panicking::(panic|assert_failed)|option::unwrap_failed|result::unwrap_failed)',row)}
    records={}
    with decode() as dis:
        for name,check,args in [
                ('::virt::Drive>::new',activation,(dma,)),
                ('::virt::Drive>::submit',submission,(dma,wait,aborts)),
                ('drop_glue::<prism_image::virt::Drive>',withdrawal,(dma,aborts))]:
            start,size=symbol(name)
            offset=text[4]+start-text[3]
            body=elf[offset:offset+size]
            code={start+4*i:line.replace(',',' ').split() for i,line in enumerate(dis(body,start))}
            tested=check(code,*args)
            for address in tested:
                try:
                    check({**code,address:['nop']},*args)
                except ValueError:
                    continue
                raise ValueError(('ineffective DMA witness',name,address,code[address]))
            records[check.__name__]=dict(start=start,bytes=size,digest=sha256(body).hexdigest(),
                                         refused=sorted(tested))
    return dict(firmware=sha256(elf).hexdigest(),regions=records)


if __name__=='__main__':
    print(json.dumps(audit(Path('image/kernel.elf')),indent=2))
