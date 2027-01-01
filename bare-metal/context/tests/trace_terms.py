"""Typed equation constructors shared with the Prism Desktop trace lowering."""
import re
from families import require

INFIX={'add':'+','sub':'-','mul':'*','orr':'|||','and':'&&&','eor':'^^^'}
PORTS=18 # AAPCS64 x0..x17. x18 is platform specific.
class Outside(Exception):pass

def schema(expected,actual,*,preserve_zero=False):
    # Replace identical typed literals on both sides with the same universal
    # variable. Reject any substitution that loses an occurrence or its width.
    values={}
    def variable(m):
        if preserve_zero and m[0].startswith('0#'):return m[0]
        return 'v'+str(values.setdefault(m[0],len(values)))
    sides=[[re.sub(r'\b\d+#\d+\b',variable,s) for s in side] for side in (expected,actual)]
    constants=list(values)
    for strings,original in zip(sides,(expected,actual),strict=True):
        require(tuple(re.sub(r'\bv(\d+)\b',lambda m:constants[int(m[1])],s) for s in strings)
                ==original,'lossy operand substitution')
    return [sides,[int(c.split('#')[1]) for c in constants]],constants

def constructor_for(law):
    (left,right),_=law
    if left==right:return 'refl'
    return 'normalize' if any(' ≤ 0#' in item for item in left+right) else 'zero_or'


def theorem(name,law,constructor=None):
    (left,right),widths=law
    args=' '.join(sorted(set(re.findall(r'\ba[0-9]+\b',' '.join(left+right)))))
    variables=' '.join(f'(v{i} : BitVec {w})' for i,w in enumerate(widths))
    # Both lists include unchanged outputs. The translator separately checks
    # fallthrough for one instruction or return to LR for a complete leaf.
    if constructor is None:constructor=constructor_for(law)
    proof={'refl':'rfl','zero_or':'simp only [BitVec.zero_or]',
           'normalize':'simp only [BitVec.le_zero_iff, eq_comm]'}[constructor]
    bind=f'({args} : BitVec 64)' if args else ''
    return (f'theorem {name} {bind} {variables} :\n'
            f'    [{", ".join(left)}] =\n    [{", ".join(right)}] := by {proof}\n'
            f'#print axioms {name}\n')

def expression(op, xs, width):
    # Booleans occupy one p-code byte. Numerals and arithmetic stay at
    # their declared widths. Lean type checking rejects width mismatches.
    a, *rest = xs
    b = rest[0] if rest else None
    if op == 'COPY': return a
    if op == 'INT_ZEXT': return f'(BitVec.zeroExtend {width} {a})'
    if op == 'INT_SEXT': return f'(BitVec.signExtend {width} {a})'
    if op == 'INT_RIGHT': return f'({a} >>> {b})'
    if op == 'INT_LEFT': return f'({a} <<< {b})'
    infix = {'INT_XOR':'^^^', 'INT_MULT':'*', 'INT_SUB':'-', 'INT_ADD':'+', 'INT_AND':'&&&', 'INT_OR':'|||'}
    if op in infix: return f'({a} {infix[op]} {b})'
    if op in ('INT_SBORROW','INT_SCARRY','INT_CARRY','INT_SLESS'):
        fn={'INT_SBORROW':'ssubOverflow','INT_SCARRY':'saddOverflow',
            'INT_CARRY':'uaddOverflow','INT_SLESS':'slt'}[op]
        cond=f'BitVec.{fn} {a} {b}'
    elif op in ('INT_LESSEQUAL','INT_LESS','INT_EQUAL','INT_NOTEQUAL'):
        sign={'INT_LESSEQUAL':'≤','INT_LESS':'<','INT_EQUAL':'=','INT_NOTEQUAL':'≠'}[op]
        cond=f'{a} {sign} {b}'
    elif op == 'BOOL_NEGATE': cond=f'{a} = 0'
    elif op in ('BOOL_AND','BOOL_OR'):
        sign='∧' if op=='BOOL_AND' else '∨'
        cond=f'{a} ≠ 0 {sign} {b} ≠ 0'
    else: raise ValueError(('unsupported predicate semantics', op))
    return f'(if {cond} then 1#{width} else 0#{width})'
