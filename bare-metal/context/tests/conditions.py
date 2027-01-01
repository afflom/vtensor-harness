"""Finite A64 condition algebra. Every bit indexes one possible NZCV input.

The syntax translator starts from ARM ConditionHolds. The p-code translator
starts from boolean operations on individual SLEIGH register coordinates.
Their results agree exactly when every input valuation agrees.
"""
from functools import lru_cache
from operator import and_,or_,xor
from trace_terms import Outside
from families import require

NZCV=('NG','ZR','CY','OV')
DOMAIN=1<<len(NZCV)
ALL=(1<<DOMAIN)-1
# A64 condition field, in pairs. Bit zero complements the predicate except AL/NV.
PAIRS=(('eq','ne'),('hs','lo'),('mi','pl'),('vs','vc'),
       ('hi','ls'),('ge','lt'),('gt','le'),('al','nv'))
INDEX={name:(base,invert) for base,pair in enumerate(PAIRS) for invert,name in enumerate(pair)}
def holds(name,nzcv):
    if name not in INDEX:raise Outside
    base,invert=INDEX[name]
    n,z,c,v=(bool(nzcv&(1<<bit)) for bit in reversed(range(len(NZCV))))
    yes=(z,c,n,v,c and not z,n==v,not z and n==v,True)[base]
    return yes != bool(invert and base!=len(PAIRS)-1)


@lru_cache(None)
def condition(name):
    return sum(1<<i for i in range(DOMAIN) if holds(name,i))


class Predicate(str):
    """A truth table and its typed Lean expression over the same packed flags."""
    def __new__(cls,mask,port):
        require(0<=mask<=ALL,'invalid condition table')
        value=f'(BitVec.setWidth 8 (({mask}#{DOMAIN} >>> (BitVec.setWidth {len(NZCV)} a{port})) &&& 1#{DOMAIN}))'
        obj=str.__new__(cls,value)
        obj.mask=mask
        obj.port=port
        return obj

    def inverse(self):
        return Predicate(ALL^self.mask,self.port)


def compose(op,values):
    if not values or not all(isinstance(v,Predicate) for v in values):raise Outside
    first=values[0]
    if op=='BOOL_NEGATE' and len(values)==1:return first.inverse()
    if len(values)!=2 or first.port!=values[1].port:raise Outside
    fun={'BOOL_AND':and_,'BOOL_OR':or_,'BOOL_XOR':xor,'INT_EQUAL':lambda a,b:ALL^(a^b),
         'INT_NOTEQUAL':xor}.get(op)
    if not fun:raise Outside
    return Predicate(fun(first.mask,values[1].mask),first.port)


def sources(ports):
    return {key:sum(1<<i for i in range(DOMAIN) if (i>>bit)&1)
            for bit,key in enumerate(reversed(ports))}
