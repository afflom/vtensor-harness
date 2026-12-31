"""Recover and validate the linked A64 unsigned quotient and minimum.

Trust LLVM's instruction decoding, AAELF symbols and the enclosing ABI.
This proves the arithmetic slice, not the liveness of every allocation.
"""
from hashlib import sha256
import json
from pathlib import Path
import re
import sys

from instructions import decode, output


def need(value, why):
    if not value:
        raise ValueError('admission slice: '+why)


def extract(path):
    elf = path.read_bytes()
    start, offset, size = (int(v, 16) for v in re.search(
        r'\] \.text\s+PROGBITS\s+(\w+)\s+(\w+)\s+(\w+)', output('readelf','-SW',path)).groups())
    entries = [line.split() for line in output('nm','-C','-S',path).splitlines()
               if line.endswith('::context::admit')]
    (entry,) = entries
    pc, length = (int(v, 16) for v in entry[:2])
    need(start <= pc < pc+length <= start+size, 'outside text')
    body = elf[offset+pc-start:][:length]
    return dict(firmware=sha256(elf).hexdigest(), address=pc, body=body.hex())


def lift(record):
    pc, body = record['address'], bytes.fromhex(record['body'])
    with decode() as decoder:
        return [line.replace('\t',' ').split(' ',1) for line in decoder(body,pc)]


def deductions(ops, entry, empty, room, limit, transfer, scores):
    # Abstract the platform boundary load. Carry the staged matrix and
    # successor arguments from the local Rust ABI through the allocator
    # arithmetic. A BL can destroy caller-saved registers and all flags.
    registers = {f'x{i}': (arg, set()) for i,arg in enumerate(
        ('output','suffix','limit','fixed','growth'))}
    registers['xzr'] = (0, set())
    flags = None
    budget = None
    def get(key):
        if key.startswith('#'):
            return int(key[1:]), set()
        return registers.get(key, (None,set()))
    for i in range(entry):
        op,*operand=ops[i]
        if op in ('nop','str','stp','cbnz'):
            continue
        if op=='bl':
            for reg in range(19):
                registers.pop('x'+str(reg),None)
            flags=None
            continue
        d,*args=operand[0].split(', ')
        if op=='cbz':
            need(i==empty and get(d)[0]=='limit' and d==limit, 'lost limit dependency')
            budget=get(d)[1] | {i}
            continue
        if op=='cmp':
            need(budget is not None and i==entry-1 and len(args)==1,'wrong admission comparison')
            bound,origin=get(args[0])
            if ops[entry][0]=='b.hi':
                # floor(available / 2^k) > b iff available >= (b+1)*2^k.
                shifted,dep=get(d)
                need(shifted and shifted[:2]==('shift',room) and get(room)[1] <= dep,
                     'unverified comparison shift')
                bound=(bound+1)<<shifted[2]
                origin |= dep
            else:
                need(d==room,'wrong availability source')
            need(bound==scores+transfer,'readout and transfer not covered')
            value,proof=get(room)
            need(value==('sat',('sat',('sat','edge','start'),'fixed'),'growth'),
                 'mismatched free interval and live deductions')
            return sorted(budget | origin | proof | {i,entry})
        if op=='ldp':
            need(args[1].startswith('[') and len(args)==2,'unknown boundary load')
            registers[d]=('start',{i})
            registers[args[0]]=('edge',{i})
            continue
        dest='x'+d[1:] if d.startswith('w') else d
        a,da=get(args[0])
        if op in ('adr','adrp'):
            registers[dest]=(None,set())
        elif op=='mov':
            registers[dest]=(a,da|{i})
        elif op=='movk':
            before,db=get(dest)
            need(isinstance(before,int) and isinstance(a,int),'unbound constant')
            shift=int(args[1].removeprefix('lsl #'))
            registers[dest]=((before & ~(0xffff<<shift)) | (a<<shift),db|{i})
        elif op in ('add','sub','subs'):
            b,db=get(args[1])
            if len(args)>2:
                need(args[2:]==['lsl #12'] and isinstance(b,int),'unexpected shifted addend')
                b <<= 12
            if op=='subs':
                flags=(('difference',a,b),da|db|{i})
                registers[dest]=flags
            elif isinstance(a,int) and isinstance(b,int):
                registers[dest]=((a+b if op=='add' else a-b), da|db|{i})
            else:
                registers[dest]=(None,set())
        elif op=='lsr':
            shift,ds=get(args[1])
            need(0 < shift < 64 and args[0]==room and dest!=room,'invalid comparison shift')
            registers[dest]=(('shift',room,shift),da|ds|{i})
        elif op=='csel':
            b,db=get(args[1])
            need(a==0 and args[2]=='lo' and flags==(b,db) and b[0]=='difference',
                 'incorrect saturation or stale flags')
            registers[dest]=(('sat',*b[1:]),da|db|{i})
        else:
            raise ValueError('unsupported deduction instruction '+op)
    raise ValueError('unverified admission comparison')


def check(ops, rates, transfer, scores):
    # Use SSA values for the multiplier, pre-subtraction and post-shift.
    # Registers are discovered from data flow, independent of allocation.
    (product,) = [i for i,op in enumerate(ops) if op[0]=='umulh']
    values = {}
    pos = product
    accepted = {'mov','movk','cmp','sub','cset','ldr'}
    while pos and ops[pos-1][0] in accepted:
        pos -= 1
    need(pos > 0 and ops[pos-1][0]=='bl','unbounded incoming arithmetic')
    start = pos
    def immediate(s):
        need(re.fullmatch(r'#\d+',s),'not an unsigned immediate')
        return int(s[1:])
    def read(r):
        need(re.fullmatch(r'x\d+',r),'non-word operand')
        return values.get(r,('input',r))
    def take():
        nonlocal pos
        op, args=ops[pos]
        pos += 1
        return op,args.split(', ')
    def saved(d,slot):
        need(slot=='[sp]' and re.fullmatch(r'x\d+',d),'unrecognized saved input')
        stores=[line for line in ops[:pos] if line[0].startswith('st')
                and line[-1].endswith(', [sp]')]
        need(len(stores)==1 and stores[0][0]=='stp' and stores[0][1].startswith('x1, '),
             'unverified suffix spill')
        values[d]=('input','saved suffix')
    flags = None
    while pos<product:
        op,args=take()
        dest,source,*extra=args
        if op=='ldr':
            saved(*args)
            continue
        if op=='cset':
            need(not extra and source=='hi' and flags[1]==1 and re.fullmatch(r'w\d+',dest),
                 'wrong feedback condition')
            values['x'+dest[1:]]=('feedback',flags[0])
            continue
        read(dest)
        if op=='cmp':
            need(not extra,'unexpected comparison')
            if source.startswith('#'):
                need(flags is None,'unexplained prior flags')
                flags=(read(dest),immediate(source))
            else:
                flags=(read(dest),read(source))
        elif op=='sub':
            value=immediate(extra[0])
            if len(extra)>1:
                need(extra[1:]==['lsl #12'],'unsupported subtraction')
                value <<= 12
            values[dest]=('difference',read(source),value)
        else:
            value=immediate(source)
            if op=='movk':
                (shift,)=extra
                need(shift.startswith('lsl #'),'invalid immediate patch')
                amount=immediate(shift.split()[1])
                prior=read(dest)
                need(isinstance(prior,int),'partial multiplier')
                value=(prior & ~(0xffff<<amount)) | (value<<amount)
            else:
                need(not extra,'invalid immediate')
            values[dest]=value
    op,(dest,a,b)=take()
    left,right=read(a),read(b)
    if isinstance(left,int):
        left,right=right,left
    need(isinstance(right,int) and isinstance(left,tuple) and left[0]=='difference' and
         left[1][0]=='input' and left[2]==transfer,'wrong unsigned quotient numerator')
    values[dest]=('high',right)
    # Interpret the register/condition data flow up to the refusal branch.
    while True:
        op,args=take()
        if op=='cmp':
            x,y=args
            flags=(read(x),read(y))
        elif op=='ldr':
            saved(*args)
        elif op=='csel':
            d,x,y,condition=args
            need(flags==(read(x),read(y)) and condition in ('hi','lo'),'unverified select')
            values[d]=('min' if condition=='lo' else 'max',*flags)
        elif op=='lsr':
            d,x,shift=args
            need(read(x)==('high',right),'division not derived from high word')
            values[d]=('quotient',immediate(shift))
        elif op=='b.hs':
            # Unsigned quotient >= demand skips exactly the zero check.
            # This admits empty demand even when the quotient is zero.
            (skip,)=args
            skip_to=pos-1+immediate(skip)//4
            need(immediate(skip)%4==0, 'unaligned branch')
            break
        else:
            raise ValueError('unsupported quotient operation '+op)
    quotient,demand=flags
    need(quotient[0]=='quotient' and demand[0]=='max' and demand[1][0]=='input' and
         demand[2][0]=='feedback' and demand[2][1][0]=='input' and
         len({left[1],demand[1],demand[2][1]})==3, 'conflated dependencies')
    if ops[pos][0]=='cbz':
        op,(chosen,distance)=take()
        need(skip_to==pos and read(chosen)==('min',*flags), 'zero quotient lost')
    else:
        # On the path quotient < demand, a zero quotient is equivalent
        # to a dividend below the exact common positive divisor.
        divisor=0
        while pos<skip_to and ops[pos][0] in ('mov','movk'):
            op,(dest,source,*rest)=take()
            need(re.fullmatch(r'w\d+',dest) and immediate(source)<1<<16,'invalid divisor load')
            if op=='mov':
                need(not rest and not divisor,'invalid low half')
                divisor=immediate(source)
                reg='x'+dest[1:]
            else:
                need(rest==['lsl #16'] and reg=='x'+dest[1:] and divisor<1<<16,'invalid high half')
                divisor |= immediate(source)<<16
        need(set(rates.values())=={divisor}, 'wrong zero quotient boundary')
        op,(dividend,bound)=take()
        need(op=='cmp' and read(dividend)==left and bound==reg and dividend!=bound,
             'wrong zero quotient comparison')
        op,(distance,)=take()
        need(op=='b.lo' and skip_to==pos,'inconsistent admission branch')
    def destination(i, offset):
        delta=int(offset.removeprefix('#'))
        need(delta % 4 == 0 and 0 <= i + delta//4 < len(ops), 'invalid jump')
        return i + delta//4
    refuse=destination(pos-1,distance)
    # Require the same refusal block selected at zero output budget.
    # The earlier unsigned fit check must enter this exact arithmetic.
    (entry,)=[i for i,(code,*_) in enumerate(ops[:start]) if code in ('b.hs','b.hi')
              and destination(i,ops[i][1])==start]
    (empty,)=[i for i,(code,*_) in enumerate(ops[:entry]) if code=='cbz'
              and ops[i][1].split(', ')[0]==demand[2][1][1]]
    need(refuse==entry+1==destination(empty,ops[empty][1].split(', ')[1]),
         'inconsistent zero-budget and zero-capacity branches')
    charge=deductions(ops, entry, empty, left[1][1], demand[2][1][1], transfer, scores)
    # Every dividend is a word. The high product followed by LSR is
    # floor(x*m/p). Discharge Grant.reciprocal with the worst dividend.
    bits=64
    scale=1<<(bits+quotient[1])
    error={}
    for mode,rate in rates.items():
        residual=right*rate-scale
        need(rate>0 and residual>=0 and ((1<<bits)-1)*residual<scale,'inexact reciprocal for '+mode)
        error[mode]=residual
    return dict(first=start,stop=pos,deductions=charge,multiplier=right,scale=scale,error=error)


def verify(folder, linked=False):
    record=json.loads((folder/'grant-machine.json').read_text())
    if linked:
        need(extract(Path('image/kernel.elf'))==record,'different executable')
    model=json.loads((folder/'result.json').read_text())
    need(record['firmware']==model['candidate']['firmware'],'different candidate')
    page=json.loads((folder/'readiness.json').read_text())['pageBytes']
    rates=json.loads((folder/'profiles.json').read_text())['peaks']
    need(set(rates)=={'advance','observe'},'absent cut')
    # Reconstruct the function spans and branch words independently of nm.
    control=json.loads((folder/'control.json').read_text())
    image=json.loads((folder/'processor.json').read_text())
    need(control['image']==image['firmware']==record['firmware'],'different control image')
    pc=image['origin']
    edge=pc+4*sum(f['instructions'] for f in image['processor']['functions'].values())
    body=bytes.fromhex(record['body'])
    for words,sites in control['bodies']:
        if pc==edge:
            pc=(pc+7)//8*8+image['processor']['literalBytes']
        if pc==record['address']:
            need(len(body)==4*words,'partial arithmetic function')
            for index,word in sites:
                need(int.from_bytes(body[index*4:index*4+4],'little')==word,'changed transfer word')
            break
        pc+=4*words
    else:
        raise ValueError('linked admission function missing')
    ops=lift(record)
    from grant_receipt import readout_storage
    scores=readout_storage(folder)
    proof=check(ops,rates,page,scores)
    for i in [*proof['deductions'], *range(proof['first'],proof['stop'])]:
        changed=ops.copy()
        changed[i]=['nop']
        try:
            check(changed,rates,page,scores)
        except (ValueError,TypeError,IndexError):
            continue
        raise ValueError('unobserved slice dependency '+str(i))
    return proof


if __name__=='__main__':
    directory=Path(sys.argv[1])
    if '--capture' in sys.argv:
        with (directory/'grant-machine.json').open('x') as f:
            print(json.dumps(extract(Path('image/kernel.elf')),indent=2),file=f)
    print(json.dumps(verify(directory,True)))
