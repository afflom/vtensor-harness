"""Challenge assembly on a complete image. Use the smallest actual disclosed program."""
from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'system'))
from assemble import emit
from encoding import Rule, select, schema, realize, incidence, catalogue, WIDTH
from control import require
import struct
from transfer_law import Machine


def refuse(operation,reason):
    try:
        operation()
    except ValueError as e:
        if reason not in str(e):
            raise
    else:
        raise AssertionError('accepted '+reason)


def challenge(receipt,stream):
    programs=json.loads(receipt.read_bytes())['programs'].values()
    image=min(programs,key=lambda p:sum(r['words'] for r in p['regions']))['image']
    bindings=[]
    with stream.open() as file:
        for line in file:
            name,kind,row=json.loads(line)
            if name!=image:continue
            if kind=='layout':layout=row
            if kind=='binding':bindings.append(row)
            if kind=='encodings':forms=row
            if kind=='definitions':laws=row
    machine=Machine()
    with TemporaryDirectory() as tmp:
        def run(records=bindings,constructors=forms,terms=laws):
            emit(layout,records,constructors,terms,Path(tmp),image,machine)
        refuse(lambda:run(bindings[1:]),'binding outside domain')
        refuse(lambda:run(bindings[:1]+bindings),'binding outside domain')
        refuse(lambda:run(bindings[1::-1]+bindings[2:]),'binding outside domain')
        refuse(lambda:run(constructors=forms+forms[:1]),'unused physical inputs')
        # Keep the emitted bytes intact while lying about their semantics.
        changed=deepcopy(laws)
        op=next(op for _,(_,ops,_) in changed for op in ops if op[0]=='INT_ADD')
        op[0]='INT_SUB'
        refuse(lambda:run(terms=changed),'generated transfer differs')
        # Change a semantic operand not used in constructors. A byte comparison
        # alone would accept this image as well.
        swapped=deepcopy(bindings)
        for _,_,values,form,_ in swapped:
            used={ref[1] for ref in forms[form][1][2] if ref}
            free=set(range(len(values)))-used
            if free:
                n=free.pop()
                values[n]=str(int(values[n])+1)
                break
        else:
            raise AssertionError('no independent coordinate')
        refuse(lambda:run(swapped),'generated transfer differs')
        assert not list(Path(tmp).iterdir())
        bad=deepcopy(forms)
        bad[0][1][1][0][1]='unverified'
        refuse(lambda:run(constructors=bad),'unadmitted encoding relation')
        refuse(lambda:run(records=bindings+bindings[:1]),'unused physical inputs')
        bad=deepcopy(bindings)
        bad[0][4].append(0)
        refuse(lambda:run(records=bad),'wrong field arity')
    # A forged raw instruction masquerading as a fully fixed selector
    # must fail, even if the original word would be identical.
    for rule in catalogue()[1]:
        values=tuple(0 for _ in rule.fields)
        word=rule.realize(values)
        actual,vector=select(word)
        require(vector==rule,'dropped vector incidence')
        definition=schema(actual,vector)
        refuse(lambda:realize((*definition[:-1],None),actual.project(word)),
               'unadmitted encoding relation')
        refuse(lambda:realize((('raw',),(1<<WIDTH)-1,word,(),None),()),
               'unadmitted encoding relation')
        refuse(lambda:rule.realize((-1,*values[1:])),'operand outside field')
        refuse(lambda:rule.realize((False,*values[1:])),'operand outside field')
        refuse(lambda:Rule(rule.origin,rule.mask,rule.fixed,rule.fields[:-1]),'unaccounted field')
        refuse(lambda:Rule(rule.origin,rule.mask,rule.fixed,rule.fields*2),'conflicting field')
    # A destructive operation must retain all argument positions even
    # when all three register numbers alias. Check actual executable sites.
    exercised=0
    with stream.open() as file:
        for line in file:
            _,kind,row=json.loads(line)
            if kind!='encodings':continue
            for _,(_,definition,_) in row:
                origin=definition[-1]
                if not origin:continue
                (reads,output),=origin[-1]
                if output not in reads:continue
                rule,=(v for v in catalogue()[1] if v.origin[-2][0]==origin[-2][0]
                       and list(v.origin[-2][1])==origin[-2][1])
                for coordinates in (range(len(rule.fields)),[0]*len(rule.fields)):
                    word=rule.realize(tuple(coordinates))
                    observed=[]
                    machine.lift(struct.pack('<I',word),0,{},{},
                                 lambda pc,w,ops,k:observed.append(incidence(machine,w,ops)))
                    (_,args,dest),=observed
                    require([a[0] for a in args]==reads and
                            all(a[1]==dest[1] for a in args if a[0]==output),
                            'destructive dependency changed')
                    exercised+=1
    print('Refused altered selectors, incidence, ownership, coordinates and transfers.',
          'Exercised',exercised,'destructive vector bindings.')


if __name__=='__main__':
    challenge(*map(Path,sys.argv[1:]))
