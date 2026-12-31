"""One physical relation for each linked image. No dynamic authority by inference from addresses."""
from collections import Counter
from hashlib import sha256
import json
import re
from base64 import b64encode
from pathlib import Path
import subprocess

from families import address, require
from control import WORD


def factor(row,kind,ports):
    """Alpha rename register/temporary slices while retaining every occurrence.

    The shape is a reusable decoder rule. Only instantiating *all* its
    parameters recovers an effect. A shared shape is not shared arithmetic.
    """
    variables={}
    overlap=[]
    def slot(v):
        if v is None or isinstance(v,str):
            return v
        domain,at,width=v
        if v not in variables:
            if domain in ('register','unique'):
                for (space,begin,size),idx in variables.items():
                    if space==domain and begin<at+width and at<begin+size:
                        overlap.append((idx,len(variables),at-begin))
            variables[v]=len(variables)
        return domain,width,variables[v],ports.get(v)
    sequence=tuple((op,slot(out),tuple(slot(arg) for arg in args)) for op,out,args in row)
    return (kind,sequence,tuple(overlap)),tuple(variables)


def expand(shape,operands):
    def lookup(v):
        if v is None or isinstance(v,str):
            return v
        domain,width,key,_=v
        binding=operands[key]
        require((binding[0],binding[2])==(domain,width),'changed port domain')
        return binding
    return [(op,lookup(out),tuple(lookup(x) for x in inputs)) for op,out,inputs in shape[1]]


def catalog(terms):
    # Terms are ordered arrays of strings, natural indices and byte widths.
    root=Path(__file__).resolve().parents[1]
    import os
    harness=Path(os.environ.get('HARNESS',root.parent.parent))
    js="""import {kappa} from './node_modules/prism-code/src/blake3.mjs';
import {canonicalJson} from './node_modules/prism-code/src/archive.mjs';
import {readFileSync} from 'node:fs';
console.log(JSON.stringify(JSON.parse(readFileSync(0)).map(x=>kappa(Buffer.from(canonicalJson(x))))));"""
    result=subprocess.check_output(['node','--input-type=module','-e',js],cwd=harness,
                                    input=json.dumps(terms).encode())
    keys=json.loads(result)
    require(len(keys)==len(terms)==len(set(keys)),'aliased effect definitions')
    return keys


class Effects:
    def __init__(self,profile,firmware,listing):
        self.terms={}
        self.profile=profile
        self.ports={tuple(v):n for n,v in enumerate(profile['ports'])}
        self.image=firmware
        self.listing=listing
        self.syntax={}
        self.forms={}

    def emit(self,kind,value):
        print(json.dumps([self.image,kind,value],separators=(',',':')),file=self.listing)

    def layout(self,data,text,spans,machine):
        from coordinates import Coordinates
        self.coordinates=Coordinates(machine)
        # Exclude every instruction. Keep headers, literal pools, data and trailer.
        prior=0
        gaps=[]
        for start,stop in spans:
            at=text[4]+start-text[3]
            require(prior<=at and stop>start and start%WORD==stop%WORD==0,'invalid code domain')
            gaps.append([b64encode(data[prior:at]).decode(),start,(stop-start)//WORD])
            prior=at+stop-start
        self.emit('layout',[gaps,b64encode(data[prior:]).decode()])

    def begin(self):
        self.demand=Counter()
        self.count=Counter()
        self.binding=sha256()

    def observe(self,pc,word,row,kind):
        shape,substitution=factor(row,kind,self.ports)
        require(expand(shape,substitution)==row,'lossy machine projection')
        key=self.terms.setdefault(shape,len(self.terms))
        self.demand[key]+=1
        self.count['words']+=1
        self.count['steps']+=len(row)
        for op,out,args in row:
            if op in ('LOAD','STORE'):
                self.count[op]+=1
                self.count[op+' bytes']+=out[2] if op=='LOAD' else args[1][2]
            elif op=='CALLOTHER':
                self.count['external']+=1
        item=[pc,word,key,[str(v[1]) for v in substitution]]
        self.binding.update(json.dumps(item,separators=(',',':')).encode()+b'\n')
        if self.listing:
            # The opcode (including any numerical suffix) belongs to the law.
            op,sep,args=self.syntax.pop(pc).partition('\t')
            parts=re.split(r'(0x[0-9a-fA-F]+|[0-9]+)',args)
            parts[0]=op+sep+parts[0]
            fields=tuple(parts[::2])
            plan,residual=self.coordinates.sources(pc,fields,parts[1::2],substitution)
            form=(key,fields,plan)
            template=self.forms.setdefault(form,len(self.forms))
            self.emit('binding',[pc,key,item[3],template,residual])

    def end(self):
        return dict(terms=sorted(self.demand.items()),uses=dict(self.count),bindings=self.binding.hexdigest())

    def finish(self,regions):
        terms=list(self.terms)
        keys=catalog(terms)
        if self.listing:
            require(not self.syntax,'unconsumed syntax')
            forms=[[keys[key],fields,plan] for key,fields,plan in self.forms]
            self.emit('encodings',list(zip(catalog(forms),forms)))
            self.emit('definitions',list(zip(keys,terms)))
        for region in regions:
            effect=region['effects']
            effect['definitions']=address([(keys[i],n) for i,n in effect.pop('terms')])
        return dict(terms=len(terms),domain=address([self.profile,keys]))

def mapped_family(memory):
    roles={'.'+name:role for name,role,_ in memory['sections']}
    def apply(env):
        va,size,flags,used,content,members=env
        require(va>=memory['ram']+memory['firmwarePrefix'] and size>0 and members and
                all(name in roles for name in members),'unbound load')
        require('R' in flags and not ('W' in flags and 'E' in flags) and
                all((roles[name]=='load' and used==size) or
                    (roles[name] in ('zero','reserve') and used==0 and flags=='RW')
                    for name in members),'unauthorized initialization')
        return [size,flags,used,content]
    return apply


def ownership_family(profile):
    # The witness comes from the input object's extent, reconstructed fixups
    # and exact post-relocation image. It grants no behavioral equivalence.
    def apply(env):
        start,size,code,section,placement=env
        first,length,original,archive,fixups,relocations=placement
        require(section==first and first<=start and 0<size and start+size<=first+length and
                size%WORD==0 and original and relocations and 0<=fixups<=length//WORD and
                profile['translation']=='identity','missing section ownership')
        return [start+size,code]
    return apply


def substrate(program,binary,board,space,laws):
    """Join origin, initialization and the authority environment before effects."""
    record=binary['realization']
    memory=board['memory']
    require((record['limit'],record['stack'])==space and
            record['limit']==sum(record['segments'][-1][:2]) and 0<record['stack']<record['limit'],
            'changed primary stack or bank boundary')
    mapped=record['segments']
    roles={'.'+name:mode for name,mode,_ in memory['sections']}
    at=memory['ram']+memory['firmwarePrefix']
    groups=[]
    for name,base,n,rights in record['extents']:
        require(base>=at and n>0 and name in roles,'overlapping or unknown section')
        at=base+n
        owners=[row for row in mapped if row[0]<=base and at<=row[0]+row[1]]
        require(len(owners)==1 and owners[0][2]==rights and name in owners[0][-1],
                'unmapped section or permissions')
        groups.append(name)
    require(groups==[name for row in mapped for name in row[-1]],'hidden initialization')
    require(record['extents'][-1][1:]==[space[0]-space[1],space[1],'RW'] and
            roles[groups[-1]]=='reserve','unbound primary stack')
    require([row[:5] for row in mapped]==binary['mappings'],'unmatched authority extent')
    prior=memory['ram']+memory['firmwarePrefix']
    require(mapped[0][0]==prior,'unowned boot extent')
    for row in mapped:
        base,size,flags,used,content,names=row
        require(base>=prior,'overlapping initial lifetimes')
        prior=base+size
        laws.instance('mapped realization',(program,base),row[1:5],memory,row)
    (start,length,_,_,_,_),=[row for row in mapped if 'E' in row[2]]
    sections={item[0]:item for item in record['sections']}
    require(len(sections)==len(record['sections']),'duplicate physical origin')
    at=start
    for section,size,*_ in record['sections']:
        require(section==at and size>0,'missing section or overlapping ownership')
        at+=size
    require(at==start+length,'incomplete text realization')
    prior=0
    for pc,target in record['data']:
        require(pc>=prior and any(va<=pc and pc+8<=va+used and 'E' not in flags
                                  for va,_,flags,used,_,_ in mapped),'unmapped data operand')
        prior=pc+8
    binding=address([program,binary['image'],binary['machine'],binary['transformations'],
                     board,binary['launches'],binary['control'],record])
    for reg,origin in zip(binary['regions'],record['regions'],strict=True):
        pos,n,code,section=origin
        require(pos==reg['start'] and n==reg['words']*WORD and code==reg['code'] and
                section in sections and reg['effects']['uses']['words']==reg['words'],
                'wrong region origin or transformation coverage')
        laws.instance('physical ownership',(program,pos),[pos+n,code],board['processor']['environment'],
                      [*origin,sections[section]],[('mapped realization',(program,start))])
    return binding
