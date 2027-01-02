import assert from 'node:assert/strict';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {read,rows,sources,verify,decide,graph} from './verify.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {bound} from '../cover/decision.mjs';
import {validate} from '../extent-team/catalog.mjs';
import {replay} from '../volume/verify.mjs';
import layout from '../../prism/cover/layout.json' with {type:'json'};
import fixed from '../../prism/extent-team/catalog.json' with {type:'json'};
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import directory from '../../prism/loader/catalog.json' with {type:'json'};
import pin from '../../prism/volume/pin.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};

export function compare(oracle,binding){
  assert.equal(oracle.proof,identity(binding));
  assert.equal(binding.worker.workerSha256,prior.worker.workerSha256);
  assert.equal(binding.worker.modelKappa,prior.worker.modelKappa);
  assert.equal(binding.addresses.runtime,binding.worker.moduleSha256);
  assert.equal(binding.wasm,prior.wasmSha256);
  const {control,candidate}=oracle.observations;
  const lengths=layout.original.map(r=>r.header);
  assert.deepEqual(candidate.original,lengths);
  assert.deepEqual(control.original,lengths);
  assert.deepEqual(candidate.output,control.output);
  assert.equal(control.merged,candidate.merged);
  assert.equal(candidate.output.reduce((n,row)=>n+row.tensors,0),pin.volume.operands);
  for(const r of candidate.output)assert.match(r.digest,/^[a-f0-9]{64}$/);
  assert.deepEqual(candidate.output.map(({digest,tensors,...r})=>r),layout.output);
  assert.deepEqual(candidate.phases.sources,lengths);
  assert.deepEqual(candidate.phases.indices,[]);
  assert.equal(candidate.phases.merged.length,1);
  assert.equal(candidate.merged,pin.volume.bytes+candidate.phases.merged[0]);
  const sums=row=>Object.fromEntries(['sources','merged','indices'].map(k=>[k,
    row.phases[k].reduce((n,x)=>{assert(Number.isSafeInteger(x)&&x>0);return n+x;},0)]));
  return {control:sums(control),candidate:sums(candidate)};
}
export function numerical(binding,gap,damage,prefill,lifecycle){
  assert.deepEqual(gap,{task:'gap',reason:'Fixed extent identity mismatch'});
  assert.equal(damage.task,'damage');
  assert.equal(damage.reason,'Weight frame address mismatch');
  assert(damage.bytes>0);
  assert.equal(prefill.arm,'candidate');
  assert.equal(prefill.volume,true);
  assert.equal(prefill.binding,identity(binding));
  assert.equal(prefill.task,'prefill');
  assert.equal(prefill.preflight,validate(fixed).reduce((n,r)=>n+r.bytes,0));
  assert.equal(prefill.loaderBytes,directory.delivered);
  assert.equal(prefill.unconfirmed,0);
  for(const k of ['usage','scores'])assert.deepEqual(prefill[k],prior.runs.prefill[k]);
  for(const k of ['routeMacs','transportColumns'])assert.equal(prefill.counters[k],prior.runs.prefill.pins[k]);
  assert.deepEqual(Object.keys(lifecycle).sort(),Object.keys(prior.runs).sort());
  for(const [key,row] of Object.entries(lifecycle)){
    for(const k of ['usage','scores'])assert.deepEqual(row[k],prior.runs[key][k]);
    assert(Number.isSafeInteger(row.sourceBytes)&&row.sourceBytes>=0);
    if(!prior.runs[key].sourceBytes)assert.equal(row.sourceBytes,0);
  }
}
export async function settle(dir,action){
  const protocol=await verify(dir);
  const first=rows(dir,'first'),second=rows(dir,'reverse');
  const decision=decide(first,second);
  const [binding,oracle,recovery,gap,damage,prefill,lifecycle]=
    ['binding','headers','recovery','gap','damage','prefill','lifecycle'].map(k=>read(dir,k));
  const bytes=compare(oracle,binding);
  assert.equal(recovery.root,model.root);
  assert.equal(recovery.logicalBytes,pin.volume.bytes+pin.headerBytes);
  assert.equal(recovery.fileBytes,pin.volume.size+pin.headerBytes+pin.catalogBytes);
  assert.deepEqual(recovery.certificate,first[0].chat.certificate);
  numerical(binding,gap,damage,prefill,lifecycle);
  const code=sources(['tools/headers/settle.mjs','tools/headers/numerical.mjs','tools/headers/qualify.sh',
    'tools/cover/trial.mjs','tools/probe-browser.mjs','test/browser-headers.test.mjs']);
  const plan=graph([
    ['volume',[],{code,recovery,parent:replay('prism/volume')}],
    ['sources',['volume'],{pin,layout,cover:bound('prism/cover'),binding}],
    ['writer',['sources'],{oracle,bytes}],
    ['integrity',['writer'],{gap,damage}],
    ['arithmetic',['integrity'],{prefill,lifecycle}],
    ['protocol',['writer'],protocol],
    ['offline',['protocol','arithmetic'],{first,second}],
    ['decision',['offline'],decision]
  ]);
  if(action==='issue'){
    writeRecord(join(dir,'equivalence.json'),await issue(plan));
    writeRecord(join(dir,'decision.json'),decision);
  }
  assert.deepEqual(read(dir,'decision'),decision);
  return check(plan,read(dir,'equivalence'));
}
if(import.meta.main)console.log(await settle(...process.argv.slice(2)));
