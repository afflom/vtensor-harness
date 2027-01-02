import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {GGML_TYPES} from '../../src/packer/gguf-uorc-packer.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
const {graph,read,sources}=await import('../headers/verify.mjs');
const {comparison}=await import('../proof-owner/verify.mjs');
import {phases,clocks,tasks} from '../proof-owner/protocol.mjs';
const {history}=await import('../occupancy/settle.mjs');
import {resolve} from './schedule.mjs';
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
  ...['schedule.mjs','probe.mjs','lower.mjs','oracle.mjs','build.sh','inspect.sh','rows.mjs','qualify.sh','verify.mjs'].map(f=>'tools/coefficient-grant/'+f)];
const digest=d=>assert.match(d,/^[0-9a-f]{64}$/);
export function linked({modules,records},proof=derive()){
  const [a,b]=modules;
  assert.equal(modules.length,2);
  assert.equal(a.module,prior.wasmSha256);
  digest(b.module);
  assert.notEqual(a.module,b.module);
  const domain=new Set(proof.families.map(f=>f.name));
  assert.deepEqual(new Set(records.map(r=>r.suffix)),domain);
  for(const p of modules)assert.deepEqual(new Set(Object.keys(p.stats)),domain);
  for(const k of domain){
    assert(a.stats[k].copies>0);
    assert.equal(b.stats[k].copies,0);
    assert(a.stats[k].dot>0&&b.stats[k].dot>0);
  }
  const shapes=new Set();
  let single=0,shared=0;
  for(const row of records){
    const {suffix,width,rows,bytes,widths,times}=row;
    const key=[suffix,width,rows].join('/');
    assert(!shapes.has(key));
    shapes.add(key);
    const type=Object.values(GGML_TYPES).find(t=>'prism_'+t.name.toLowerCase()===suffix);
    assert.equal(type.superBlockBytes,bytes);
    assert(Number.isSafeInteger(width)&&width>0&&width%type.blockElements===0);
    assert(Number.isSafeInteger(rows)&&rows>0);
    assert.equal(widths.length,proof.relation.bytes+1);
    for(const d of [row.digest,row.leaf,...widths])digest(d);
    assert.deepEqual(times.map(v=>v.length),[2,2]);
    assert(times.flat().every(t=>Number.isFinite(t)&&t>0));
    single+=rows+1;
    shared+=widths.reduce((n,_,i)=>n+(i?i+1:0),0);
  }
  return {single,shared,shapes:shapes.size};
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
  const {source,result,lib,...proof}=read(dir,'program');
  const group=read(dir,'group-rows'),block=read(dir,'block-rows');
  const schedule=resolve(group,block);
  assert.deepEqual(read(dir,'schedule'),schedule);
  assert.deepEqual(proof,derive(schedule.order));
  const variants=['group','block'].map(order=>{
    const program=read(dir,order+'-program');
    assert.deepEqual(program,{...derive(order),source,lib,result:program.result});
    assert.match(program.result,/^blake3:[0-9a-f]{64}$/);
    return program;
  });
  for(const key of [source,result,lib])assert.match(key,/^blake3:[0-9a-f]{64}$/);
  assert.notEqual(source,result);
  assert.notEqual(lib,proof.predecessor);
  const rows=read(dir,'rows'),coverage=linked(rows,proof);
  for(const choice of [group,block]){
    assert.deepEqual(linked(choice,proof),coverage);
    const results=r=>r.records.map(({times,...record})=>record);
    assert.deepEqual(results(choice),results(rows));
  }
  const [base,wasm]=rows.modules.map(p=>p.module);
  const owner={base,wasm,worker:prior.worker,relation:identity(proof),program:lib};
  const sweep=read(dir,'oracle');
  if(publish){
    for(const phase of Object.keys(phases))for(const arm of phases[phase])for(const task of tasks)
      assert(!existsSync(join(dir,[phase,arm,task].join('-')+'.json')));
    assert.deepEqual(sweep,await oracle(schedule.order));
    writeRecord(join(dir,'owner.json'),owner);
  }
  assert.deepEqual(read(dir,'owner'),owner);
  const plan=graph([
    ['domain',[],{grant,prior:prior.wasmSha256,sources:sources(inputs)}],
    ['prepared-views',['domain'],{source,lib,variants}],
    ['group',['prepared-views'],group],
    ['block',['prepared-views'],block],
    ['preparation',['group','block'],{schedule,result,proof}],
    ['agreement',['preparation'],{coverage,rows,sweep}],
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
