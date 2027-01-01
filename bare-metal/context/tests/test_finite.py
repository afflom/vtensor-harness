"""Adversarial checks of the finite-function theorem, independent of receipts."""
from copy import deepcopy
from finite_machine import domain,validate,projection,closed_effects
from control import WORD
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
        frame,uses=closed_effects(source,*basis[:2])
        leaf,=[r for r in binary['regions'] if r['start']==source['entry']]
        require(frame==leaf['continuity'] and uses==leaf['effects']['uses'],'wrong leaf cost or frame')
        # Entering the second word bypasses a guard even if the first
        # instruction and every in-domain result are individually valid.
        for aliases,delta,reason in [
            (leaf['names'],WORD,'interior finite entry'),
            ([*leaf['names'],'other'],0,'wrong finite implementation')]:
            forged=dict(binary,regions=[dict(leaf,names=aliases)])
            try:
                projection(forged,{source['entry']-WORD:('bl',source['entry']+delta)},leaf['names'][0])
            except ValueError as error:
                require(reason in str(error),'unrelated rejection')
                count+=1
            else:
                raise ValueError('accepted a foreign entry')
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
