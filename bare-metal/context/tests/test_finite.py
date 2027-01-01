"""Adversarial checks of the finite-function theorem, independent of receipts."""
from copy import deepcopy
from finite_machine import domain,validate
from families import require


def challenge(programs,documents):
    relation,=set(doc['transition'] for doc in documents.values())
    basis=domain(next(iter(documents.values())))
    require(relation and all(domain(doc)==basis for doc in documents.values()),'unshared domain')
    count=0
    for name,binary in programs.items():
        source=binary['finite']
        profile=binary['machine']
        validate(source,profile,*basis)
        def reject(f):
            nonlocal count
            try:
                validate(f,profile,*basis)
            except ValueError:
                count+=1
            else:
                raise ValueError(('accepted an incorrect linked transformation',name))
        # Every element, including a refusal, is necessary. Vary actual
        # physical bytes without relying on a broken signature to reject.
        size=len(bytes.fromhex(source['data']))//len(basis[2])
        for i in range(len(basis[2])):
            data=bytearray.fromhex(source['data'])
            data[i*size]^=1
            reject(dict(source,data=data.hex()))
        reject(dict(source,base=source['base']+1))
        rejected=deepcopy(source)
        rejected['abi']['inputs'].reverse()
        reject(rejected)
        def find(f,op):
            return next((row,i) for row in f['rows'] for i,x in enumerate(row) if x[0]==op)
        repeated=deepcopy(source)
        row,i=find(repeated,'LOAD')
        row.insert(i,deepcopy(row[i]))
        reject(repeated)
        escape=deepcopy(source)
        row,i=find(escape,'RETURN')
        row[i-1][2]=[escape['abi']['inputs'][0]]
        reject(escape)
        unauthorized=deepcopy(source)
        row,i=find(unauthorized,'LOAD')
        row[i][1]=profile['ports'][0]
        reject(unauthorized)
        # A bypassed domain guard can be invisible on all valid inputs.
        # The complement proof must detect the additional memory read.
        for i,row in enumerate(source['rows']):
            if row and row[-1][0]=='CBRANCH':
                bypass=deepcopy(source)
                bypass['rows'][i].pop()
                reject(bypass)
    print('Rejected',count,'numerical, placement, read, return and domain substitutions')
