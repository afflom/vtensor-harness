import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
const {graph,read,sources}=await import('../headers/verify.mjs');
const {comparison}=await import('../proof-owner/verify.mjs');
import {phases,clocks,tasks} from '../proof-owner/protocol.mjs';
const {history}=await import('../occupancy/settle.mjs');
const {linked}=await import('../coefficient-grant/verify.mjs');
import previous from '../../prism/coefficient-grant/rows.json' with {type:'json'};
import sweep from '../../prism/coefficient-grant/oracle.json' with {type:'json'};
import {derive as linear} from '../linear-use/lower.mjs';
import {derive} from './lower.mjs';
import {oracle} from './oracle.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import grant from '../../prism/cover/grant.json' with {type:'json'};

const inputs=['tools/linear-use/lower.mjs','tools/interleave/lower.mjs','tools/interleave/check.rs',
  'prism/products/rows.rs','pages/activations/src/lib.rs','tools/scaled/rows.mjs','src/packer/gguf-uorc-packer.mjs',
  'tools/affine-dot/qualify.sh','tools/image/operands.mjs','tools/grid-translation/probe.mjs',
  'tools/proof-owner/measure.sh','tools/proof-owner/protocol.mjs','tools/proof-owner/verify.mjs',
  'tools/column-domain/resolve.mjs','tools/column-domain/settle.mjs','tools/occupancy/probe.mjs',
  'tools/occupancy/settle.mjs','tools/cover/trial.mjs','tools/probe-browser.mjs',
  ...['verify.mjs','probe.mjs','lower.mjs','oracle.mjs','inspect.sh','rows.mjs'].map(f=>'tools/coefficient-grant/'+f),
  ...['lower.mjs','oracle.mjs','build.sh','qualify.sh','verify.mjs'].map(f=>'tools/coefficient-stream/'+f)];

export function coverage(rows,proof=derive()){
  const counts=linked(rows,proof);
  const domain=r=>r.records.map(({times,...record})=>record);
  assert.deepEqual(domain(rows),domain(previous));
  const [base,stream]=rows.modules;
  assert.deepEqual(base,previous.modules[0]);
  for(const {name} of proof.families){
    // Both the producer-consumer product and shared product must survive linking.
    assert(stream.stats[name].dot>previous.modules[1].stats[name].dot);
  }
  return counts;
}

async function seal(dir,name,plan,publish){
  const file=join(dir,name+'.json');
  if(publish){
    assert(!existsSync(file));
    writeRecord(file,await issue(plan));
  }
  return check(plan,read(dir,name));
}
export async function protocol(dir,publish=false){
  assert.deepEqual(read(dir,'grant'),grant);
  const {result,lib,...proof}=read(dir,'program');
  assert.deepEqual(proof,derive());
  const {proof:relation}=linear();
  assert.equal(proof.linear,relation.decision);
  assert.deepEqual(proof.predicate,relation.predicate);
  assert.equal(result,proof.rows);
  assert.match(lib,/^blake3:[0-9a-f]{64}$/);
  const rows=read(dir,'rows'),counts=coverage(rows,proof);
  const [base,wasm]=rows.modules.map(p=>p.module);
  const owner={base,wasm,worker:prior.worker,relation:identity(proof),program:lib};
  assert.deepEqual(read(dir,'oracle'),sweep);
  if(publish){
    for(const phase of Object.keys(phases))for(const arm of phases[phase])for(const task of tasks)
      assert(!existsSync(join(dir,[phase,arm,task].join('-')+'.json')));
    assert.deepEqual(sweep,await oracle());
    writeRecord(join(dir,'owner.json'),owner);
  }
  assert.deepEqual(read(dir,'owner'),owner);
  const plan=graph([
    ['domain',[],{grant,prior:prior.wasmSha256,sources:sources(inputs)}],
    ['lifetime',['domain'],{predicate:proof.predicate,linear:proof.linear}],
    ['prepared',['domain'],proof.shared],
    ['consumption',['lifetime','prepared'],{lib,proof}],
    ['agreement',['consumption'],{counts,rows,sweep}],
    ['provider',['agreement'],owner],
    ['observation',['provider'],{tasks,phases,clocks}]
  ]);
  return seal(dir,'protocol',plan,publish);
}
export async function verify(dir,mode='check'){
  const agreement=await protocol(dir,mode==='commit');
  if(mode==='commit')return agreement;
  const lifecycle=read(dir,'check-candidate-lifecycle');
  history(lifecycle);
  const errors=['damage','gap'].map(task=>{
    const result=read(dir,'check-candidate-'+task);
    assert.deepEqual(result,read('prism/headers',task));
    return result;
  });
  const {rows,ledger,price}=comparison(dir);
  const decision={...price,ledger,selected:price.gate.eligible?read(dir,'owner').wasm:prior.wasmSha256};
  const plan=graph([
    ['protocol',[],agreement],
    ['integrity',['protocol'],{lifecycle,errors}],
    ['execution',['protocol'],{rows,ledger}],
    ['selection',['integrity','execution'],decision]
  ]);
  const result=await seal(dir,'equivalence',plan,mode==='issue');
  if(mode==='issue')writeRecord(join(dir,'decision.json'),decision);
  assert.deepEqual(read(dir,'decision'),decision);
  return result;
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
