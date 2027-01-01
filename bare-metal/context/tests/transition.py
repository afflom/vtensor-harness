"""Linked finite calls. Keep the two continuation paths distinct."""
import struct
from control import WORD
from families import require
from finite_machine import exact, evaluate, singleton
from transfer_law import forget
from retirement import WORDS


def separation(machine,rows,result,extent):
    """Which edge follows each possible reply, conditional on ordinary return?"""
    def run(reply):
        state={tuple(result):exact(reply)}
        for pc,word,row in rows:
            if not row:
                law=WORDS.get(word)
                require(law and not law['event'] and not law['writes'],'unverified guard step')
            state={key:v for key,v in state.items() if key[0]!='unique'}
            def read(port):
                if port[0]=='const':
                    return exact(port[1])
                require(port in state,'guard depends on unrelated entry state')
                return state[port]
            for i,(op,out,args) in enumerate(row):
                if op=='CBRANCH':
                    target,condition=args
                    require(pc==rows[-1][0] and i==len(row)-1 and target[0]=='ram',
                            'nonterminal transition predicate')
                    taken=singleton(read(condition))
                    require(taken in (0,1),'invalid transition predicate')
                    return target[1] if taken else pc+WORD
                require(out and out[0] in ('unique','register') and op not in ('LOAD','CALLOTHER'),
                        'unproved effect before transition predicate')
                value=evaluate(op,out,args,list(map(read,args)))
                forget(state,out,machine.modulus)
                state[out]=value
        raise ValueError('missing transition predicate')
    accepted={run(reply) for reply in range(extent)}
    refused=run(extent)
    require(len(accepted)==1 and refused not in accepted,'success and refusal not separated')
    return [accepted.pop(),refused]


def caller(machine,words,transfers,starts,owner,site,record,shape,extent):
    """Resolve arguments only along the local straight-line predecessor."""
    end=owner+WORD*starts[owner]['words']
    kind,entry=transfers[site]
    require(kind=='bl' and entry==record['entry'],'unproved invocation')
    boundaries={dst for op,dst in transfers.values() if dst is not None}
    first=site
    while first>owner and first not in boundaries and first-WORD not in transfers:
        first-=WORD
    stop=site+WORD
    while stop<end and stop not in transfers:
        stop+=WORD
    require(stop<end and transfers[stop][0]=='b.','unguarded finite reply')
    data=b''.join(struct.pack('<I',words[p]) for p in range(first,stop+WORD,WORD))
    rows,_=machine.lift(data,first,transfers,{})
    index=(site-first)//WORD
    state={}
    for row in rows[:index]:
        state,_=machine.step(state,row,lambda _:0,project=lambda *_:None)
    arguments=[]
    for port,n in zip(record['abi']['inputs'][:len(shape)],shape,strict=True):
        value=state.get(tuple(port))
        known=value[1] if value and value[0]=='constant' else None
        require(known is None or 0<=known<n,'out-of-domain constant invocation')
        arguments.append(known)
    guard=[(pc,words[pc],row) for pc,row in
           zip(range(site+WORD,stop+WORD,WORD),rows[index+1:],strict=True)]
    exits=separation(machine,guard,record['abi']['result'],extent)
    require(all(pc%WORD==0 and any(lo<=pc<lo+WORD*r['words'] for lo,r in starts.items())
                for pc in exits),'foreign reply edge')
    return dict(owner=owner,code=starts[owner]['code'],first=first,site=site,
                inputs=arguments,continuation=site+WORD,branch=stop,success=exits[0],refusal=exits[1])


def origins(rows,first,abi,values):
    """Reconstruct the input value slice, keeping partial writes and aliases.
    Memory replies are distinct symbolic inputs at their exact read sites.
    Their addresses and validity remain obligations of the physical owner.
    """
    def span(port,pc):
        space,at,n=port
        require(space in ('unique','register'),'nonlocal port')
        return {(space,pc if space=='unique' else None,i) for i in range(at,at+n)}
    outputs=[]
    for port,value in zip(abi['inputs'],values):
        if value is not None:
            outputs.append(['constant',value])
            continue
        needed=span(port,None)
        reads=[]
        for i in reversed(range(len(rows))):
            pc=first+i*WORD
            for j in reversed(range(len(rows[i]))):
                op,out,args=rows[i][j]
                if out is None:continue
                target=span(out,pc)
                if not needed&target:continue
                require(target==needed,'partial or overlapping input definition')
                needed-=target
                if op=='LOAD':
                    reads.append([pc,j,out[2]])
                else:
                    require(op in ('COPY','INT_ZEXT'),'unproved call operand source')
                    source,=args
                    require(source[2]==out[2] if op=='COPY' else source[2]<out[2],
                            'incorrect input width')
                    needed.update(span(source,pc))
        if reads:
            require(len(reads)==1 and not needed,'partial or mixed read origin')
            outputs.append(['read',*reads[0]])
        else:
            require(needed==span(port,None),'unproved input register')
            outputs.append(['incoming',list(port)])
    require(len(outputs)==len(values),'missing call coordinate')
    return outputs
