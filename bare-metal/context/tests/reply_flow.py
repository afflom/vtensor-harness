"""Successful scalar reply flow, conditional on the admitted load image.

This is a projection of linked equations, not permission to execute them.
Follow both arms until the next unresolved dependency. Never identify a
physical owner from the value written to it.
"""
from pathlib import Path
import struct

from control import WORD
from families import address, require
from finite_machine import evaluate, exact, singleton
from trace_laws import Ports, derive
from provider_authority import backing


def images(directory,programs):
    from programs import build
    from completion import load,insert
    result={'provider':backing(Path('image/kernel.elf'),programs['provider'])}
    def visit(name,path,archive):
        insert(result,name,backing(path,programs[name]))
    require(build(directory,visit=visit)==load(directory/'program-images.json') and
            result.keys()==programs.keys(),'changed reply image domain')
    return result


def cells(port):
    space,base,size=port
    return [(space,i) for i in range(base,base+size)]


def literal(n,width):
    return tuple(n.to_bytes(width,'little'))


class Slice:
    """Little-endian byte projection. An unreduced byte retains a fresh identity."""
    def __init__(self,segments):
        self.segments=segments
        self.state={}
        self.loads={}
        self.writes=[]
        self.lookups=[]

    def read(self,port):
        if port[0]=='const':return literal(port[1],port[2])
        require(port[0] in ('register','unique'),'non-scalar port')
        require(port[0]!='unique' or all(k in self.state for k in cells(port)),
                'unbound instruction temporary')
        return tuple(self.state.get(k,('incoming',k)) for k in cells(port))

    def put(self,port,value):
        self.state.update(zip(cells(port),value,strict=True))

    def invoke(self,abi,link,reply):
        for port in [link,*abi['writes']]:
            self.put(port,tuple(('clobber',k) for k in cells(port)))
        self.put(abi['result'],literal(reply,abi['result'][2]))

    def instruction(self,pc,row):
        self.state={k:v for k,v in self.state.items() if k[0]=='register'}
        for j,(op,out,args) in enumerate(row):
            if op in ('CBRANCH','BRANCH'):
                require(j==len(row)-1 and args[0][0]=='ram','ambiguous local branch')
                return
            values=list(map(self.read,args))
            if op=='STORE':
                self.writes.append((pc,j,*values))
                continue
            require(out and out[0] in ('register','unique'),'unbound register effect')
            value=tuple(('symbol',pc,j,k) for k in cells(out))
            if op=='LOAD':
                at,=values
                self.loads[pc,j]=at
                if numeric(at):
                    a=int.from_bytes(at,'little')
                    loaded=self.segments.read(a,out[2])
                    if loaded is not None:
                        value=loaded
                        self.lookups.append((pc,j,a,out[2]))
            elif op in ('COPY','INT_ZEXT'):
                src,=values
                require(len(src)==out[2] if op=='COPY' else len(src)<out[2],'bad copy width')
                value=src+(0,)*(out[2]-len(src))
            elif op in ('INT_ADD','INT_SUB','INT_LEFT','INT_MULT','INT_AND','INT_OR') and all(map(numeric,values)):
                numbers=[exact(int.from_bytes(v,'little')) for v in values]
                value=literal(singleton(evaluate(op,out,args,numbers)),out[2])
            elif op=='INT_ADD' and numeric(values[1]):
                # Canonical address in the word ring. Retain all source bytes.
                src,delta=values
                n=int.from_bytes(delta,'little')
                value=src if not n else tuple(('plus',src,n,i) for i in range(out[2]))
            self.put(out,value)


def numeric(value):
    return all(type(x) is int for x in value)


def successor(rows,extent):
    """Compare the same output coordinate at every accepted result."""
    require(len(rows)==extent and extent>0,'partial reply domain')
    return all(numeric(v) and int.from_bytes(v,'little')==i for i,v in enumerate(rows))


def follow(machine,disassemble,binary,words,edges,segments,extent):
    ports=Ports(machine)
    record=binary['finite']
    abi=record['abi']
    proved={k for k,_,_ in binary['trace']['schemas']}
    decoded={}
    def step(pc):
        if pc not in decoded:
            word=words[pc]
            body=struct.pack('<I',word)
            line,=disassemble(body,pc)
            row,=machine.lift(body,pc,edges,{})[0]
            law=derive(ports,pc,line,row)
            if law is not None:
                require(address(law[0]) in proved,'missing reply equation')
                if any(op=='CBRANCH' and args[0][0]=='const' for op,_,args in row):law=None
            decoded[pc]=row,address([pc,word,law]) if law is not None else None
        return decoded[pc]

    def arm(path,accepted,setup,prefix):
        caller=path['caller']
        first,site,branch=(caller[k] for k in ('first','site','branch'))
        traces=[Slice(segments) for _ in range(extent if accepted else 1)]
        equations=prefix.copy()
        def execute(pc):
            row,key=step(pc)
            if key is None:return False
            equations.append(key)
            for state in traces:state.instruction(pc,row)
            return True
        source=path['sources'][0]
        origin=setup.loads[tuple(source[1:3])] if source[0]=='read' else None
        for reply,state in enumerate(traces):
            state.state=setup.state.copy()
            state.invoke(abi,machine.link,reply if accepted else extent)
        for pc in range(site+WORD,branch+WORD,WORD):require(execute(pc),'unresolved guard')
        pc=caller['success' if accepted else 'refusal']
        visited=set(range(first,branch+WORD,WORD))
        frontier='cycle'
        while pc not in visited:
            visited.add(pc)
            kind,target=edges.get(pc,(None,None))
            if kind and kind!='b':
                frontier=kind
                break
            if not execute(pc):
                frontier='unproved'
                break
            pc=target if kind=='b' else pc+WORD
        stores=[]
        for group in zip(*(s.writes for s in traces),strict=True):
            pos,j,dst,value=group[0]
            require(all(v[:2]==(pos,j) for v in group),'different store order')
            same=origin is not None and source[3]==len(value) and all(v[2]==origin for v in group)
            carries=accepted and successor([v[3] for v in group],extent)
            stores.append([pos,j,len(value),same,carries])
        handoff=accepted and frontier=='bl' and edges[pc][1]==record['entry'] and successor(
            [s.read(abi['inputs'][0]) for s in traces],extent)
        return dict(stop=pc,frontier=frontier,stores=stores,handoff=handoff,
                    lookups=[s.lookups for s in traces],equations=address(equations))

    calls=[]
    initial=[]
    for path in binary['trace']['paths']:
        caller=path['caller']
        setup=Slice(segments)
        prefix=[]
        for pc in range(caller['first'],caller['site'],WORD):
            row,key=step(pc)
            require(key is not None,'unresolved setup')
            prefix.append(key)
            setup.instruction(pc,row)
        initial.append([caller['site'],setup.lookups,address(setup.writes)])
        calls.append([caller['site'],arm(path,True,setup,prefix),arm(path,False,setup,prefix)])
    return initial,calls
