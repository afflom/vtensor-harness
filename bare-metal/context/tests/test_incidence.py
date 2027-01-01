"""Challenge byte coverage with every alias partition of the admitted vector fields."""
from collections import Counter
from functools import cache
from pathlib import Path
from hashlib import sha256
import json
import struct
import sys

from control import require, intervals
from processor import inspect
from placement import symbol
from transfer_law import Machine
from encoding import select, incidence


def partitions(n):
    """Restricted growth strings enumerate each equality relation once."""
    if n==0:
        yield ()
        return
    for labels in partitions(n-1):
        for rank in range(max(labels,default=-1)+2):
            yield (*labels,rank)


def lifted(machine,rule,assignment):
    word=rule.realize(assignment)
    require(select(word)[1]==rule,'changed selector on register substitution')
    observations=[]
    machine.lift(struct.pack('<I',word),0,{},{},
                 lambda pc,w,row,kind:observations.append(incidence(machine,w,row)))
    (op,inputs,output),=observations
    (roles,destination),=rule.origin[-1]
    require(op==rule.origin[-2][0] and [x[0] for x in inputs]==list(roles)
            and destination==output[0],'argument order changed')
    locations=dict(zip((name for name,*_ in rule.fields),assignment,strict=True))
    for role,loc,_ in inputs:
        require((loc[1]==output[1][1])==(locations[role]==locations[destination]),
                'changed destination alias')
    return tuple((role,tuple(b-loc[1] for b in missing)) for role,loc,missing in inputs)


def audit(image,receipt):
    machine=Machine()
    data=image.read_bytes()
    expected=receipt[sha256(data).hexdigest()]
    checked,_,_,text,_,_,_=inspect(data,symbol(image))
    counts=Counter()
    @cache
    def challenge(rule):
        n=len(rule.fields)
        # Distinct formal registers separate reaching reads by input field.
        # Retain these obligations even when aliasing hides a gap at one PC.
        roles=lifted(machine,rule,tuple(range(n)))
        for labels in partitions(n):
            actual=lifted(machine,rule,labels)
            counts['partitions']+=1
            for (role,need),(name,gap) in zip(roles,actual,strict=True):
                require(role==name,'lost argument occurrence')
                if set(need)-set(gap):
                    counts['masked argument gaps']+=1
        return roles
    for begin,end in intervals(data,text,checked['functions'],checked['literalBytes']):
        at=text[4]+begin-text[3]
        for word, in struct.iter_unpack('<I',data[at:at+end-begin]):
            _,rule=select(word)
            if not rule:
                continue
            roles=challenge(rule)
            actual=lifted(machine,rule,rule.project(word))
            counts['sites']+=1
            for (role,need),(name,gap) in zip(roles,actual,strict=True):
                require(role==name,'changed physical argument')
                counts['arguments']+=1
                counts['physical gaps']+=bool(gap)
                counts['physical bytes']+=len(gap)
                counts['unresolved roles']+=bool(need or gap)
    for counter,field in [('sites','vectorSites'),('arguments','reads'),
                          ('physical gaps','absentReads'),('physical bytes','absentBytes')]:
        require(counts[counter]==expected[field],'different operand coverage: '+field)
    require(counts['unresolved roles']>=counts['physical gaps'],'dropped aliased role')
    print(image.name,dict(counts))


if __name__=='__main__':
    receipt=json.load(sys.stdin)
    for path in sys.argv[1:]:
        audit(Path(path),receipt)
