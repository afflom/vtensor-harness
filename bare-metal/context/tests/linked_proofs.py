"""Independently bind static authority and ordered operand demands to linked ARM64 bytes."""
from collections import Counter
from hashlib import sha256
from itertools import groupby
from pathlib import Path
import json
import re
import struct
import sys

from completion import load, require, insert, digest, requirements
from control import WORD, transfer, recover
from encoding import incidence, select
from families import address
from finite_machine import projection, domain, validate, exact, evaluate, singleton
from instructions import decode
from processor import PROFILE
from test_incidence import partitions
from retirement import WORDS
from transfer_law import Machine, location, forget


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
    require(all(pc in words for pc in exits),'foreign reply edge')
    return dict(owner=owner,code=starts[owner]['code'],first=first,site=site,
                inputs=arguments,continuation=site+WORD,branch=stop,success=exits[0],refusal=exits[1])


def ordered(machine, rule, word, text, row):
    """Join LLVM coordinates, ACLE argument order and SLEIGH physical spans.

    Read from the input frame before writing ANY byte, even when multiple
    roles name one register. An implicit read must be a tied destination of
    a single opaque operation whose explicit arguments agree in order.
    """
    require(select(word)[1]==rule,'changed vector selector')
    (op,ports),((reads,dest),)=rule.origin[-2:]
    mnemonic,args=text.split(None,1)
    require(op==mnemonic,'changed vector operation')
    registers={}
    for port,number,token in zip(ports,rule.project(word),args.split(', '),strict=True):
        match=re.fullmatch(r'v(\d+)\.(\d+)([bhsd])',token)
        require(match and int(match[1])==number and
                port.split('.')[1].lower()==token.split('.')[1],'changed vector coordinate')
        lanes=int(match[2])
        width=location(machine.decoder.registers[match[3]+match[1]])[2]*lanes
        space,offset,capacity=location(machine.decoder.registers['q'+match[1]])
        require(0<width<=capacity,'invalid register width')
        insert(registers,port,(space,offset,width))
    actual,arguments,output=incidence(machine,word,row)
    require(actual==op and output==[dest,registers[dest]] and
            [(role,span) for role,span,gap in arguments]==[(role,registers[role]) for role in reads],
            'operand incidence disagreement')
    return arguments,output


def complete(machine,rule,word,text,row,implicit):
    arguments,output=ordered(machine,rule,word,text,row)
    ports=[span for role,span,gap in arguments if role not in implicit]
    for role,span,gap in arguments:
        require(not gap or role in implicit,'unexplained reaching read')
    if implicit:
        require(implicit==(output[0],) and len(row)==1,'unjustified implicit input')
        op,out,args=row[0]
        require(op=='CALLOTHER' and out==output[1] and
                [v for v in args[1:] if v[0]=='register']==ports and
                all(v[0] in ('register','const') for v in args[1:]),
                'wrong opaque operation bindings')
        # This is a dependency projection. The meaning of the userop
        # remains an independent instruction refinement obligation.
        effect=[args[0],[v for v in args[1:] if v[0]=='const']]
    else:
        effect=None
    return [effect,[[role,span] for role,span,_ in arguments],output]


def vector_law(machine,rule,disassemble):
    def instance(labels):
        word=rule.realize(labels)
        data=struct.pack('<I',word)
        text,=disassemble(data,0)
        rows=[]
        machine.lift(data,0,{},{},lambda pc,w,row,k:rows.append(row))
        row,=rows
        return word,text,row
    # Identify missing roles BEFORE substituting aliases.
    n=len(rule.fields)
    word,text,row=instance(tuple(range(n)))
    args,_=ordered(machine,rule,word,text,row)
    implicit=tuple(role for role,span,gap in args if gap)
    expected=complete(machine,rule,word,text,row,implicit)[0]
    def apply(word,text,row):
        result=complete(machine,rule,word,text,row,implicit)
        require(result[0]==expected,'changed vector operation semantics')
        return result
    cases=0
    for labels in partitions(n):
        apply(*instance(labels))
        cases+=1
    return apply,implicit,cases


def resolve(directory,listing,agenda):
    inventory=load(directory/'completion.json')
    programs=inventory['programs']
    recipes=load(directory/'construction.json')
    names={}
    for name,image in programs.items():
        insert(names,image['image'],name)
    require(names.keys()==recipes.keys(),'incomplete construction domains')
    residual={}
    for kind,rows in agenda['laws'].items():
        for key,claim in rows:
            insert(residual,(kind,tuple(key) if isinstance(key,list) else key),claim)
    require(digest(sorted(residual.items()))==agenda['missing']==inventory['summary']['missing']
            and agenda['scope']==inventory['summary']['scope'],'foreign proof agenda')
    machine=Machine()
    forms,_=requirements()
    domains=[domain(doc) for doc in forms['documents'].values()]
    require(domains and all(law==domains[0] for law in domains),'incompatible finite domains')
    shape,extent,values=domains[0]
    laws,results={},{}
    with decode() as disassemble:
        for image,group in groupby(map(json.loads,listing),lambda row:row[0]):
            name=names[image]
            binary=programs[name]
            require(binary['machine']==machine.profile,'different lifted machine')
            graph,receipt=((load(directory/'control.json'),load(directory/'processor.json'))
                           if name=='provider' else binary['evidence'])
            spans,transfers,launches,_=recover(graph,receipt,PROFILE)
            regions=binary['regions']
            starts={r['start']:r for r in regions}
            vectors=[]
            words={}
            counts=Counter()
            for (start,stop),region in zip(spans,regions,strict=True):
                require(start==region['start'] and stop==start+WORD*region['words'],'unowned interval')
                records=[]
                for pc in range(start,stop,WORD):
                    owner,pos,word,_,edge,base=next(group)
                    require((owner,pos,base)==(image,pc,start),'missing or reordered instruction')
                    records.append((pc,word,edge))
                    insert(words,pc,word)
                data=b''.join(struct.pack('<I',word) for _,word,_ in records)
                require(sha256(data).hexdigest()==region['code'],'substituted linked bytes')
                for (pc,word,edge),text in zip(records,disassemble(data,start),strict=True):
                    actual=transfer(pc,word,text)
                    require(actual==transfers.get(pc) and (list(actual) if actual else None)==edge,
                            'wrong linked control edge')
                    _,rule=select(word)
                    if not rule:
                        continue
                    if rule not in laws:
                        laws[rule]=vector_law(machine,rule,disassemble)
                    apply,implicit,_=laws[rule]
                    rows=[]
                    machine.lift(struct.pack('<I',word),pc,{},{},lambda p,w,row,k:rows.append(row))
                    row,=rows
                    view=apply(word,text,row)
                    _,args,_=incidence(machine,word,row)
                    counts.update(vectorSites=1,reads=len(args),implicit=len(implicit),
                                  absentReads=sum(bool(gap) for _,_,gap in args),
                                  absentBytes=sum(len(gap) for _,_,gap in args))
                    vectors.append([pc,start,word,address(rule.origin),view])
            require(next(group,None) is None,'unowned instruction suffix')
            require(all(counts[k]==recipes[image][k] for k in
                        ('vectorSites','reads','absentReads','absentBytes')),'inconsistent raw vector ledger')
            # Rebuild the launch and finite-call domains from independently
            # decoded transfer edges, never from a list of sampled requests.
            roots=[]
            for role,spec in PROFILE['processor']['entries'].items():
                root=receipt['processor']['functions'][spec['symbol']]['address']
                target=launches[root]
                require(spec['target'] in starts[target]['names'] and starts[root]['entry']==spec['symbol'],
                        'changed processor launch authority')
                roots.append([role,root,target,spec])
            require(set(launches)=={x[1] for x in roots},'unclaimed launch')
            segments,sites=projection(binary,transfers,'prism_transition')
            validate(binary['finite'],machine.profile,shape,extent,values)
            entry=binary['finite']['entry']
            authority=residual['entry and exception authority',name]
            application=residual['transition application',name]
            require(application[:4]==[authority[0],entry,sites,address(binary['finite'])]
                    and authority[1:4]==[binary['control'],binary['launches'],binary['mappings']],
                    'changed caller environment')
            direct=sorted(pc for pc,(_,target) in transfers.items() if target==entry and
                          not entry<=pc<entry+WORD*starts[entry]['words'])
            require(direct==sites,'unverified finite arrival')
            callers=[]
            for pc in sites:
                owner,=[lo for lo,hi in spans if lo<=pc<hi]
                callers.append(caller(machine,words,transfers,starts,owner,pc,binary['finite'],shape,extent))
            insert(results,name,dict(image=image,authority=address(authority),launches=roots,
                   application=address(application),entry=entry,segments=segments,callers=callers,
                   vectorDemand=vectors,counts=dict(counts)))
    require(results.keys()==programs.keys(),'omitted image')
    return dict(scope=agenda['scope'],baseline=agenda['missing'],images=results,
                partitions=sum(x[2] for x in laws.values()))


if __name__=='__main__':
    directory,words,agenda=map(Path,sys.argv[1:])
    with words.open() as stream:
        print(json.dumps(resolve(directory,stream,load(agenda)),sort_keys=True,separators=(',',':')))
