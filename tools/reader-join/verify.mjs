import assert from 'node:assert/strict';
import {existsSync,readFileSync,realpathSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {join,dirname} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {seal} from '../graph-cost/protocol.mjs';
import {admit} from './admit.mjs';
import {lower,resolve,specialize} from './lower.mjs';
import {schedule,witness} from './witness.mjs';
import {graph,read,sources} from '../headers/verify.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import grant from '../../prism/cover/grant.json' with {type:'json'};
const {comparison}=await import('../proof-owner/verify.mjs');
const {phases,clocks,tasks}=await import('../proof-owner/protocol.mjs');
const {history}=await import('../occupancy/settle.mjs');

const files=['tools/graph-cost/protocol.mjs','tools/graph-cost/account.mjs','tools/incidence/compile.mjs',
  'prism/obligations/reader-join.mjs','tools/quotient/build.sh','tools/quotient/qualify.sh',
  'tools/coefficient-grant/probe.mjs','tools/cover/trial.mjs','tools/probe-browser.mjs','tools/image/check.mjs',
  'tools/grid-translation/probe.mjs','tools/occupancy/probe.mjs','tools/occupancy/settle.mjs',
  'tools/proof-owner/measure.sh','tools/linear-use/build.sh','tools/lanes/browser.sh',
  ...['lower.mjs','witness.mjs','build.sh','qualify.sh','verify.mjs'].map(f=>'tools/reader-join/'+f)];

export function agreement(proof,sample,owner){
  const {groups,...shape}=schedule();
  const {before,layout,selector}=read('prism/dispatch','binding').input;
  const law=resolve();
  assert.deepEqual(proof,{input:read('prism/graph-cost','dispatch').input,output:proof.output,
    program:law.key,primitives:proof.primitives,owner:identity(specialize(proof.primitives,law).next),
    selection:selector,layout,setup:before});
  assert.notEqual(proof.input,proof.output);
  for(const key of [proof.output,proof.primitives.source,sample.source,sample.wasm])
    assert.match(key,/^blake3:[0-9a-f]{64}$/);
  assert.deepEqual(sample,{...shape,teams:[...new Set([1,2,shape.workers])],
    schedule:identity(groups),source:sample.source,wasm:sample.wasm});
  assert.deepEqual(owner.worker,prior.worker);
  assert.match(owner.wasm,/^[0-9a-f]{64}$/);
  assert.notEqual(owner.wasm,prior.wasmSha256);
  return {law,originalJoins:shape.projections+2*shape.publications,
    publications:shape.publications,drains:shape.publications-shape.projections};
}

export async function protocol(dir,publish=false,platform){
  const permission=await admit(undefined,platform);
  assert.deepEqual(read(dir,'grant'),grant);
  const proof=read(dir,'publication'),owner=read(dir,'owner');
  if(publish){
    for(const [phase,arms] of Object.entries(phases))for(const arm of arms)for(const task of tasks)
      assert(!existsSync(join(dir,[phase,arm,task].join('-')+'.json')));
    const root=join(dir,'..');
    const digest=arm=>createHash('sha256').update(readFileSync(join(root,arm,'esm/wasm/wllama.wasm'))).digest('hex');
    assert.equal(digest('candidate'),owner.wasm);
    assert.equal(digest('control'),prior.wasmSha256);
    const c=readFileSync(join(root,'wasm/incidence.c'),'utf8');
    const lowered=lower(c);
    assert.deepEqual(lowered.proof,proof);
    assert.equal(lowered.code,readFileSync(join(root,'wasm/llama.cpp/ggml/src/ggml-cpu/ggml-cpu.c'),'utf8'));
    const emcc=execFileSync('which',['emcc'],{encoding:'utf8'}).trim();
    const clang=realpathSync(join(dirname(emcc),'../bin/clang'));
    const file=join(dir,'witness.json');
    assert(!existsSync(file));
    writeRecord(file,await witness(c,clang));
  }
  const sample=read(dir,'witness');
  const demand=agreement(proof,sample,owner);
  return seal(dir,'protocol',graph([
    ['grant',[],{permission,grant,code:sources(files)}],
    ['publication',['grant'],{proof,demand}],
    ['schedule',['publication'],sample],
    ['provider',['schedule'],owner],
    ['observation',['provider'],{tasks,phases,clocks}]
  ]),publish);
}
export async function verify(dir,mode='check',platform){
  const agreement=await protocol(dir,mode==='commit',platform);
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
