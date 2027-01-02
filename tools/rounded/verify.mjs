import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
const {graph,read,sources}=await import('../headers/verify.mjs');
const {comparison}=await import('../proof-owner/verify.mjs');
import {phases,clocks,tasks} from '../proof-owner/protocol.mjs';
const {history}=await import('../occupancy/settle.mjs');
import {lower} from './lower.mjs';
import {evidence} from './oracle.mjs';
import delivery from '../../prism/image-grant/delivery.json' with {type:'json'};
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};

const inputs=['prism/products/ops.rs','prism/products/exponential.rs','prism/products/exponential.mjs',
  'prism/obligations/rounded.mjs','prism/obligations/support.mjs','prism/obligations/observation.mjs',
  'tools/affine-dot/qualify.sh','tools/rank-layout/image.mjs','tools/coefficient-grant/probe.mjs','tools/grid-translation/probe.mjs',
  'tools/proof-owner/measure.sh','tools/proof-owner/protocol.mjs','tools/proof-owner/verify.mjs',
  'tools/column-domain/resolve.mjs','tools/column-domain/settle.mjs','tools/occupancy/probe.mjs',
  'tools/occupancy/settle.mjs','tools/cover/trial.mjs','tools/probe-browser.mjs','tools/lanes/browser.sh',
  ...['lower.mjs','oracle.mjs','linked.mjs','inspect.sh','build.sh','qualify.sh','verify.mjs'].map(f=>'tools/rounded/'+f)];

export function linked({modules,rows}){
  const [a,b]=modules;
  assert.equal(modules.length,2);
  assert.equal(a.module,prior.wasmSha256);
  assert.notEqual(a.module,b.module);
  for(const m of modules){
    for(const d of [m.module,m.probe])assert.match(d,/^[a-f0-9]{64}$/);
    assert(Number.isSafeInteger(m.size)&&m.size>0&&m.hyper.calls>0);
  }
  assert(a.exp.loops>0&&b.exp.loops===0);
  assert(a.exp.div>b.exp.div&&b.exp.rem===0);
  assert.deepEqual(rows.map(r=>r.bf16),[false,true]);
  const bits=Uint16Array.BYTES_PER_ELEMENT*8;
  const raw=new Uint32Array(1),value=new Float32Array(raw.buffer);
  let count=0;
  for(let i=0;i<2**bits;i++){
    raw[0]=i<<bits;
    if(Number.isFinite(value[0]))count++;
  }
  for(const row of rows){
    assert.equal(row.count,count);
    assert.match(row.digest,/^[a-f0-9]{64}$/);
    assert.equal(row.digest,rows[0].digest);
    assert.deepEqual(row.times.map(t=>t.length),[2,2]);
    assert(row.times.flat().every(ms=>Number.isFinite(ms)&&ms>0));
  }
  return {base:a.module,wasm:b.module};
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
  const {input,result,...proof}=read(dir,'program');
  assert.deepEqual(proof,lower().proof);
  for(const hash of [input,result])assert.match(hash,/^blake3:[a-f0-9]{64}$/);
  assert.notEqual(input,result);
  const rows=read(dir,'linked');
  const owner={...linked(rows),worker:prior.worker,relation:identity(proof),program:result};
  const sweep=read(dir,'oracle'),expected=evidence();
  assert.deepEqual(sweep,{...expected,checked:2**expected.bits});
  if(publish){
    for(const phase of Object.keys(phases))for(const arm of phases[phase])for(const task of tasks)
      assert(!existsSync(join(dir,[phase,arm,task].join('-')+'.json')));
    writeRecord(join(dir,'owner.json'),owner);
  }
  assert.deepEqual(read(dir,'owner'),owner);
  const plan=graph([
    ['domain',[],{delivery,prior:prior.wasmSha256,sources:sources(inputs)}],
    ['bounds',['domain'],proof],
    ['emission',['bounds'],{input,result}],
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
