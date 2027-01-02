import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {phases,clocks,tasks} from '../proof-owner/protocol.mjs';
// The release compilers install scoped module loaders. Bind them in order.
const {graph,read,sources}=await import('../headers/verify.mjs');
const {comparison}=await import('../proof-owner/verify.mjs');
const {history}=await import('../occupancy/settle.mjs');
import {program} from './lower.mjs';
import {widths} from './linked.mjs';
import checks from '../../prism/subwords/numerical.json' with {type:'json'};
import delivery from '../../prism/image-grant/delivery.json' with {type:'json'};
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import trunk from '../../prism/trunk.json' with {type:'json'};

const inputs=['native/subwords/lower.mjs','native/factors/lower.mjs','prism/factors/contractions.json',
  'prism/obligations/occupied.mjs','prism/obligations/support.mjs','prism/obligations/observation.mjs',
  'prism/obligations/evaluate.mjs','test/browser-occupied.test.mjs','tools/stream/pair.mjs','tools/subwords/edges.rs','tools/lanes/rejection.mjs',
  'tools/affine-dot/qualify.sh','tools/rank-layout/image.mjs','tools/coefficient-grant/probe.mjs','tools/grid-translation/probe.mjs',
  'tools/proof-owner/measure.sh','tools/proof-owner/protocol.mjs','tools/proof-owner/verify.mjs',
  'tools/column-domain/resolve.mjs','tools/column-domain/settle.mjs','tools/occupancy/probe.mjs',
  'tools/occupancy/settle.mjs','tools/cover/trial.mjs','tools/probe-browser.mjs','tools/lanes/browser.sh',
  ...['lower.mjs','linked.mjs','oracle.sh','build.sh','qualify.sh','verify.mjs'].map(f=>'tools/occupied/'+f)];
const digest=s=>assert.match(s,/^[a-f0-9]{64}$/);
export function linked({modules,rows}){
  assert.equal(modules.length,2);
  const [before,after]=modules;
  assert.equal(before.module,prior.wasmSha256);
  assert.notEqual(before.module,after.module);
  assert.equal(before.tests,0);
  assert(Number.isSafeInteger(after.tests)&&after.tests>0);
  for(const m of modules){
    for(const hash of [m.module,m.probes.prism_delta,m.probes.prism_delta_words])digest(hash);
    assert(Number.isSafeInteger(m.bytes)&&m.bytes>0);
  }
  let index=0;
  const scratch=new Map();
  for(const n of widths())for(const gates of new Set([1,n]))
    for(const projection of [false,true])for(const damage of [false,true]){
      const {scores,state,scratch:words,...shape}=rows[index++];
      assert.deepEqual(shape,{n,gates,projection,damage});
      digest(scores);digest(state);
      assert(Number.isSafeInteger(words)&&words>0);
      if(scratch.has(n))assert.equal(scratch.get(n),words);
      scratch.set(n,words);
    }
  assert.equal(index,rows.length);
  return {base:before.module,wasm:after.module};
}
export function oracle(dir){
  const {edges}=read(dir,'edges'),{rejectedWasm}=read(dir,'rejection');
  assert.equal(edges,checks.checks.edges);
  assert.equal(rejectedWasm,checks.checks.rejectedWasm);
  const d=trunk.parameters.d;
  const rows=readFileSync(join(dir,'rows.csv'),'utf8').trim().split('\n');
  let i=0;
  for(const n of [d-1,d,d+1])for(const gates of new Set([1,n]))for(const projection of [true,false])
    for(const reverse of [false,true,true,false]){
      const parts=rows[i++].split(',');
      assert.deepEqual(parts.slice(0,5),[n,gates,projection,n,reverse].map(String));
      assert.equal(parts.length,7);
      for(const t of parts.slice(5))assert(Number.isSafeInteger(+t)&&+t>0);
    }
  assert.equal(i,rows.length);
  return {edges,rejectedWasm,rows};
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
  assert.deepEqual(read(dir,'delivery'),delivery);
  const {result,...proof}=read(dir,'program');
  assert.deepEqual(proof,program().proof);
  digest(result);
  assert.notEqual(proof.law,result);
  const rows=read(dir,'linked');
  const owner={...linked(rows),worker:prior.worker,relation:identity(proof),program:result};
  const sweep=oracle(dir);
  if(publish){
    for(const phase of Object.keys(phases))for(const arm of phases[phase])for(const task of tasks)
      assert(!existsSync(join(dir,[phase,arm,task].join('-')+'.json')));
    writeRecord(join(dir,'owner.json'),owner);
  }
  assert.deepEqual(read(dir,'owner'),owner);
  const plan=graph([
    ['domain',[],{delivery,prior:prior.wasmSha256,sources:sources(inputs)}],
    ['support',['domain'],proof],
    ['emission',['support'],{input:proof.law,result}],
    ['agreement',['emission'],sweep],
    ['link',['emission'],rows],
    ['provider',['agreement','link'],owner],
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
