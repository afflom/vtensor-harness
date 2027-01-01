"""Reconstruct physical ownership and transfer coverage from the emitted products."""
from hashlib import sha256
import json
from pathlib import Path
import struct
import sys
from completion import (inspect, executable, evidence, digest, functions, intervals,
                        require, symbol, PROFILE, WORD)
from objects import bindings, Elf
from transfer_law import Machine
from finite_machine import linked_function


def compare(directory,owner,program,processor,machine):
    name=program['image']
    path=directory/(name+'.elf')
    data=path.read_bytes()
    require(sha256(data).hexdigest()==name and program['machine']==machine.profile,
            'foreign executable or processor profile')
    # Re-read the immutable domain, the ABI and the instruction semantics
    # from the reconstructed image independently of the saved projection.
    leaf,_=linked_function(path,data,machine,'prism_transition')
    require(json.loads(json.dumps(leaf))=={k:v for k,v in program['finite'].items() if k!='terms'},
            'emitted finite program differs from the verified realization')
    checked,origin,funcs,text,outside,_,governed=inspect(data,symbol(path))
    lifted=dict(firmware=name,processor=checked,origin=origin,outside=outside)
    graph=evidence(data,text,funcs,checked,PROFILE)
    if owner=='provider':
        outside['refusedDuplicates']=[hex(w) for w in sorted(governed)]
        require(lifted=={k:processor[k] for k in lifted} and
                symbol(path)==(processor['bank'],processor['stack']),'changed boot inventory')
    else:
        require([graph,lifted]==program['evidence'],'changed workload inventory')
    require(digest(graph)==program['control'],'changed control projection')
    mappings=executable(path,text,data)
    require(mappings==program['mappings'],'foreign load mapping')
    elf=Elf(data,2)
    realization=program['realization']
    for key,value in bindings(elf,mappings,PROFILE).items():
        require(value==realization[key],'changed '+key)
    pointer=struct.Struct('<Q')
    for pc,target in realization['data']:
        section,=[s for s in elf.sections if s[1]==1 and s[2]&2 and not s[2]&4
                  and s[3]<=pc and pc+pointer.size<=s[3]+s[5]]
        require(pointer.unpack_from(data,section[4]+pc-section[3])==(target,),'changed data reference')
    spans=intervals(data,text,checked['functions'],checked['literalBytes'])
    aliases=functions(path,spans)
    words=(directory/(name+'.words')).read_bytes()
    start=text[3]
    pos=0
    for (first,last),region in zip(spans,program['regions'],strict=True):
        require(first==region['start'] and last-first==region['words']*WORD and
                sorted(aliases[first,last])==region['names'],'unaccounted executable extent')
        at=text[4]+first-start
        code=data[at:at+last-first]
        require(code==words[pos:pos+len(code)] and sha256(code).hexdigest()==region['code'],
                'assembled words differ from loaded text')
        pos+=len(code)
    require(pos==len(words),'unplaced instruction')


if __name__=='__main__':
    receipt,output=map(Path,sys.argv[1:])
    board=json.loads(receipt.with_name('processor.json').read_bytes())
    programs=json.loads(receipt.read_bytes())['programs']
    machine=Machine()
    for name,p in programs.items():
        compare(output,name,p,board,machine)
    print('Reconciled emitted load mappings, data operands and control evidence for',len(programs),'images')
