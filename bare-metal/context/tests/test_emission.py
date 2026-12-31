"""Challenge assembly on a complete image. Use the smallest actual disclosed program."""
from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import sys

from assemble import emit, instantiate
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
        def run(records=bindings,syntax=forms,terms=laws):
            emit(layout,records,syntax,terms,Path(tmp),image,machine)
        refuse(lambda:run(bindings[1:]),'binding outside domain')
        refuse(lambda:run(bindings[:1]+bindings),'binding outside domain')
        refuse(lambda:run(bindings[1::-1]+bindings[2:]),'binding outside domain')
        refuse(lambda:run(syntax=forms+forms[:1]),'unused physical inputs')
        # Keep the emitted bytes intact while lying about their semantics.
        changed=deepcopy(laws)
        op=next(op for _,(_,ops,_) in changed for op in ops if op[0]=='INT_ADD')
        op[0]='INT_SUB'
        refuse(lambda:run(terms=changed),'generated transfer differs')
        # Change a semantic operand not used in syntax. A byte comparison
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
    for field in ('.inst 0', 'nop\nnop','nop; nop','nop // inert'):
        refuse(lambda:instantiate([field],[]),'invalid assembly operation')
    print('Refused duplicated, missing and exchanged bindings, unused forms, changed transfers, hidden operands and raw directives')


if __name__=='__main__':
    challenge(*map(Path,sys.argv[1:]))
