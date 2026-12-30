"""Check compiled private interrupt fields across the admitted A64 domain."""
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

base=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(base/'system'))
from entry import observation
from board import PROFILE


def cases():
    # Isolate the two leaf functions with no external relocations. Only the
    # local symbols change so all assignments fit into one assembly unit.
    js=r"""
import {readFileSync} from 'node:fs';
import {entry} from './system/entry.mjs';
const x=JSON.parse(readFileSync('system/board.json')).admission.prismModel.facets.desiredState.execution;
const grants=x.processor.volatile;
const lines=[];
for(let n=0;n<x.irq.signals;n++)for(const r of grants) {
  x.irq.doorbell=n;
  x.processor.volatile=[r,...grants.filter(t=>t!==r)];
  const body=JSON.parse(entry(x).match(/global_asm!\((.*)\);/)[1]);
  for(const label of ['prism_listen','prism_signal']) {
    const start=body.indexOf('\n'+label+':\n'),end=body.indexOf('\n.size '+label+',',start);
    if(start<0||end<start)throw Error('missing notification body');
    lines.push(body.slice(start,end).replaceAll(label,'.L'+label+'_'+n+'_'+r));
  }
}
console.log(lines.join('\n'));
"""
    assembly=subprocess.check_output(['node','--input-type=module','-'],input=js,text=True,cwd=base)
    with tempfile.TemporaryDirectory() as root:
        obj=Path(root)/'signals.o'
        name='.text.prism_signals'
        rust='#![no_std]\ncore::arch::global_asm!('+json.dumps(
            '.pushsection '+name+',"ax"\n'+assembly+'\n.popsection\n')+');\n'
        sysroot=base.parent/'.local/sysroot'
        flags=['--sysroot',str(sysroot)] if sysroot.exists() else []
        subprocess.run(['rustc',*flags,'--edition=2021','--target','aarch64-unknown-none',
                        '--crate-type','lib','--emit=obj','-o',obj,'-'],input=rust,text=True,check=True)
        detail=subprocess.check_output(['readelf','-SW',obj],text=True)
        pos,size=re.findall(re.escape(name)+r'\s+PROGBITS\s+\w+\s+(\w+)\s+(\w+)',detail)[0]
        data=obj.read_bytes()[int(pos,16):int(pos,16)+int(size,16)]
        if len(data)!=int(size,16) or len(data)%4 or '.rela'+name in detail:
            raise ValueError('unresolved processor test')
        return data


def check():
    data=cases()
    pos=0
    def take(fixed,mask=0):
        nonlocal pos
        if pos+4>len(data):
            raise ValueError('unresolved code')
        value=int.from_bytes(data[pos:pos+4],'little')
        pos+=4
        if value & ~mask!=fixed:
            raise ValueError(('incorrect interrupt assignment',pos-4,hex(value),hex(fixed)))
        return value
    def temp(value):
        if value!=reg:
            raise ValueError('unauthorized live temporary')
        return value
    pairs=set()
    for line in range(PROFILE['irq']['signals']):
        for reg in PROFILE['processor']['volatile']:
            start=pos
            for service in ('listen','signal'):
                observation(service,take,temp,line)
            pairs.add(data[start:pos])
    if len(pairs)!=PROFILE['irq']['signals']*len(PROFILE['processor']['volatile']) or pos!=len(data):
        raise ValueError('ambiguous or incomplete observation bindings')
    print('Checked',len(pairs),'distinct signal and register assignments over',len(data)//4,'instructions')


if __name__=='__main__':
    check()
