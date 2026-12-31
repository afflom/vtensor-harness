// Two measurements from an independent instrument share one transport
// quantum. One stream has all samples, the other only the available prefix.
// No runtime changes are needed to price their joint issue count.
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {accounting} from '../system/machine.mjs';

const record=JSON.parse(readFileSync('system/decoder.json'));
const storage=record.admission.prismModel.facets.desiredState.execution.runtime.storage;
assert.equal(accounting(storage)+'\n',readFileSync('.local/system/costs.rs','utf8'));
const joint=structuredClone(storage);
const width=joint.selection.domains.width;
width.requests=['sum',width.requests,['ceil',['min','pages','capacity'],'ordinal']];
const invalid=[
  w=>w.requests[2][1]='unknown', w=>w.requests[1][1]='ordinal',
  w=>w.requests[2][1]=['nonempty','held'], w=>w.requests[2][2]='zero',
  w=>w.limit='pages', w=>w.domain[1]='zero', w=>delete w.requests,
  w=>w.displaced.reverse(), (w,p)=>p.requests[2][2][2]='held',
  (w,p)=>p.requests[2][1]=['sum','ordinal','one'],
  (w,p)=>p.domain[2]='held',(w,p)=>p.requests[2][2][2]=['max','length','one'],
  (w,p)=>p.requests=['ceil','held','zero'], (w,p,s)=>s.objective.reverse()
];
for(const mutate of invalid){
  const x=structuredClone(joint);
  const {width,prefix}=x.selection.domains;
  mutate(width,prefix,x.selection);
  assert.throws(()=>accounting(x),assert.AssertionError,String(mutate));
}

const dir=mkdtempSync(join(tmpdir(),'selection-'));
try{
  const exe=join(dir,'joint');
  const input=accounting(joint)+'\n'+readFileSync('tests/acquisition.rs','utf8');
  const source=join(dir,'joint.rs');
  writeFileSync(source,input);
  execFileSync('rustc',['--edition=2021','-O','-Coverflow-checks=yes','-Awarnings',source,'-o',exe]);
  console.log(execFileSync(exe,{encoding:'utf8'}).trim(), 'and refused',invalid.length,'invalid programs');
}finally{rmSync(dir,{recursive:true,force:true})}
