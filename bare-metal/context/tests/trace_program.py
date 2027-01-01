"""Compile linked instructions once per exact input. No physical grants."""
from collections import Counter
from functools import cache
from hashlib import sha256
import json
import struct

from control import transfer,WORD
from effects import Effects
from families import require,address
from instructions import decode
from proof_kernel import check_kernel
from trace_laws import Traces
from trace_terms import theorem,constructor_for
from transfer_law import Machine
from transition import caller,origins


class Equations:
    def __init__(self):
        self.terms={}
        self.bindings={}

    def equations(self,laws):
        names=[]
        parts=['import Std\n']
        for key,law in sorted(laws.items()):
            require(key==address(law),'foreign trace equation')
            name='reg_'+key
            parts.append(theorem(name,law,constructor_for(law)))
            names.append(name)
        source=''.join(parts)
        kernel=check_kernel(source,[],trace_lemmas=names)
        self.terms={k:dict(equation=v) for k,v in laws.items()}
        return kernel,source


def read_domain(binary):
    record=binary['finite']
    base=record['base']
    table=bytes.fromhex(record['data'])
    stop=base+len(table)
    # Initial geometry does not confer continued immutability.
    active=[m for m in binary['mappings'] if m[0]<stop and base<m[0]+m[1]]
    require(len(active)==1,'overlapping physical table')
    start,capacity,mode,used,content=active[0]
    require(mode=='R' and start<=base<stop<=start+used<=start+capacity,
            'unmapped or writable finite read')
    return [base,stop,sha256(table).hexdigest(),active[0]]


def certify(binary,transfers,shape,extent,sites,*,reuse):
    # Cache immutable serializations, never mutable caller objects. All
    # physical coordinates and occurrence-specific effects enter this key.
    required=('machine','image','regions','transformations','finite','mappings','text')
    frame={field:binary[field] for field in required}
    encoded=json.dumps(frame,sort_keys=True,separators=(',',':'))
    fingerprint=sha256(encoded.encode()).hexdigest()
    if not reuse:
        require(binary['trace']['projection']==fingerprint,'changed trace operands')
    report=json.loads(_compile(encoded,tuple(sorted((pc,tuple(v)) for pc,v in transfers.items())),
                              tuple(shape),extent,tuple(sites),reuse))
    report['projection']=fingerprint
    return report


@cache
def _compile(encoded,edges,shape,extent,sites,reuse):
    binary=json.loads(encoded)
    machine=Machine()
    require(machine.profile==binary['machine'],'different trace processor')
    entries=dict(edges)
    record=binary['finite']
    direct=tuple(sorted(pc for pc,(op,dst) in edges if dst==record['entry']
                        and not record['entry']<=pc<record['entry']+len(bytes.fromhex(record['code']))))
    require(direct==sites and sites,'incomplete transition call domain')
    program=Equations()
    traces=Traces(machine,reuse=reuse)
    effects=Effects(machine.profile,binary['image'],None)
    starts={r['start']:r for r in binary['regions']}
    material=[]
    calls=[]
    with decode() as disassemble:
        for region,source in zip(binary['regions'],binary['text'],strict=True):
            start=region['start']
            body=bytes.fromhex(source)
            require(len(body)==region['words']*WORD and sha256(body).hexdigest()==region['code'],
                    'different trace bytes')
            lines=list(disassemble(body,start))
            operands={}
            words={}
            for i,((word,),line) in enumerate(zip(struct.iter_unpack('<I',body),lines,strict=True)):
                pc=start+WORD*i
                words[pc]=word
                edge=transfer(pc,word,line)
                require(edge==entries.get(pc),'different trace control')
                if edge and edge[0] in ('br','blr','ret'):operands[pc]=line
            require(Counter(op.split()[0] for op in lines)==region['operations'],'changed trace operands')
            traces.begin(start)
            effects.begin()
            def observe(pc,word,row,kind):
                effects.observe(pc,word,row,kind)
                traces.observe(pc,word,lines[(pc-start)//WORD],row,kind)
            rows,_=machine.lift(body,start,entries,operands,observe)
            material.append(dict(effects=effects.end()))
            traces.finish(start,region['code'],region['words'])
            for site in sites:
                if site not in words:continue
                # The caller check needs remote exit coordinates, never
                # permission to enter them or a speculative return value.
                claim=caller(machine,words,entries,starts,start,site,record,shape,extent)
                first,branch=claim['first'],claim['branch']
                lo=(first-start)//WORD
                hi=(branch-start)//WORD+1
                index=(site-start)//WORD
                pre=traces.steps[lo:index]
                post=traces.steps[index+1:hi]
                require(None not in pre+post,'unsupported transition fragment')
                sources=origins(rows[lo:index],first,record['abi'],claim['inputs'])
                calls.append(dict(caller=claim,sources=sources,setup=address(pre),guard=address(post),
                                  instruction=words[site],condition=words[branch]))
    require([c['caller']['site'] for c in calls]==list(sites),'omitted transition path')
    require(effects.finish(material)==binary['transformations'] and
            all(r['effects']==m['effects'] for r,m in zip(binary['regions'],material,strict=True)),
            'different ordered trace bindings')
    report=traces.check(binary,program)
    # The two algorithms must publish the same representation.
    report.pop('reused')
    report['residual']=traces.residual(starts.keys()-traces.regions.keys())
    report['paths']=calls
    report['reads']=read_domain(binary)
    report['applications']=[]
    for start in sorted(traces.regions):
        region=starts[start]
        traces.bind(program,(binary['image'],start),region,report)
        binding=program.bindings.pop(('instruction refinement',(binary['image'],start)))
        frame=traces.frame(program,region,report)
        report['applications'].append([start,address([key for key,_ in binding[-1]]),address(binding),frame])
    return json.dumps(report,separators=(',',':'),sort_keys=True)


def settle(region,frame):
    """Only a local register frame with no external resource can close."""
    if not frame:return False
    state=region['continuity']
    plan=region['placement']
    require(not (region['accesses'] or region['system'] or region['retirements'] or
                 state['calls'] or state['outgoing'] or state['admitted'] or
                 plan['pending'] or plan['unresolved'] or plan['opaque']) and
            region['demand']==dict(spans=[],operands=[]) and
            plan['local']==['0','0'] and all(b==['0','0'] for _,b in plan['closure']) and
            not {'LOAD','STORE','external','CALL','CALLIND'} & region['effects']['uses'].keys(),
            'unsettled nonlocal resource')
    return True


def transition(laws,need,name,binary,binding,sites,roles,report):
    """Project the verified fragments and the still-required physical contracts."""
    record=binary['finite']
    entry=record['entry']
    common=[binding,entry,sites,address(record),roles]
    demands=[('entry and exception authority',name),('finite image',name),
             ('memory authority',(name,entry))]
    for site,path in zip(sites,report['paths'],strict=True):
        caller=path['caller']
        require(caller['site']==site and caller['success']!=caller['refusal'] and
                caller['continuation']==site+WORD,'different transition site')
        # A local equation does not prove the input denotes the live state.
        # Bind both arms and the entire environment, even for constant inputs.
        key=(name,site)
        need('state continuity',key,[binding,address(record),roles,path,
             'authorized predecessor and operands, accepted successor committed once, refusal preserves state'])
        demands.extend([('state continuity',key),('physical ownership',(name,caller['owner']))])
    laws.instance('transition application',name,common,roles,
                  [binding,record,report['paths'],roles],demands)


def application_family(roles):
    def apply(env):
        binding,record,paths,models=env
        require(roles==models and roles and paths,'missing application domain')
        sites=[path['caller']['site'] for path in paths]
        require(sorted(set(sites))==sites,'duplicate application')
        return [binding,record['entry'],sites,address(record),roles]
    return apply


def stable_read(laws,need,key,claim,report):
    name,entry=key
    lo,hi,mapping,segment=report['reads']
    # Preserve the original authority judgment. This premise covers the
    # whole physical lifetime, including DMA, aliases and exceptions.
    contract=[report['image'],entry,lo,hi,mapping,segment,
              'stable readable immutable mapping through every invocation including device and alias effects']
    need('finite backing lifetime',key,contract)
    laws.instance('memory authority',key,claim,segment[2],(claim,contract),
                  [('finite backing lifetime',key),('finite image',name),
                   ('instruction refinement',key),('mapped realization',(name,segment[0]))])


def read_family(mode):
    def apply(env):
        claim,contract=env
        _,_,lo,hi,_,segment,_=contract
        require(segment[2]==mode=='R' and segment[0]<=lo<hi<=segment[0]+segment[3],
                'incorrect read span')
        return claim
    return apply
