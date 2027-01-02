import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {lower} from './lower.mjs';
import {verify as lanes} from '../affine-dot/check.mjs';
import {checkAddresses} from '../grid-index/addresses.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import volume from '../../prism/volume/pin.json' with {type:'json'};
import {phases,clocks,tasks} from '../proof-owner/protocol.mjs';
const {comparison}=await import('../proof-owner/verify.mjs');
const {history}=await import('../occupancy/settle.mjs');
const {graph,sources,read}=await import('../headers/verify.mjs');
import {oracle} from './linked.mjs';
const numerical=await oracle();

const files=['tools/grid-translation/linked.mjs','test/browser-grid-translation.test.mjs','test/browser-image-operands.test.mjs',
  'tools/image/operands.mjs','tools/grid-translation/measure.sh','tools/grid-translation/volume.mjs',
  'tools/grid-translation/lower.mjs','tools/grid-translation/probe.mjs','tools/grid-translation/build.sh',
  'tools/grid-translation/verify.mjs','tools/grid-translation/qualify.sh','tools/grid-index/lower.mjs',
  'tools/grid-index/addresses.mjs','tools/affine-dot/lower.mjs','tools/affine-dot/linked.mjs','tools/affine-dot/check.mjs',
  'tools/affine-dot/verify.mjs','tools/affine-dot/build.sh','tools/affine-dot/measure.sh','tools/linear-use/lower.mjs',
  'tools/proof-owner/measure.sh','tools/proof-owner/verify.mjs','tools/proof-owner/protocol.mjs',
  'tools/occupancy/settle.mjs','tools/occupancy/probe.mjs','tools/cover/trial.mjs','tools/probe-browser.mjs',
  'tools/column-domain/resolve.mjs','tools/column-domain/settle.mjs','prism/obligations/affine-dot.mjs',
  'prism/obligations/proof-ledger.mjs','prism/obligations/support.mjs'];

export function binding(dir){
  const {proof}=lower();
  assert.deepEqual(read(dir,'composition'),proof);
  const [base,wasm]=read(dir,'images').map(r=>r.module);
  assert.equal(base,prior.wasmSha256);
  assert.notEqual(wasm,base);
  assert.match(wasm,/^[0-9a-f]{64}$/);
  return {wasm,base,worker:prior.worker,relation:proof.key,program:proof.target};
}
export async function inspect(dir){
  const linked=numerical(dir);
  const owner=binding(dir);
  const {proof}=lower(read(dir,'emission'));
  const {words,code,banks}=proof.addresses.domain;
  const indices=await checkAddresses();
  assert.equal(indices,banks*words*code**2);
  const pairs=await lanes();
  assert(pairs>0);
  const wat=readFileSync(join(dir,'compact.wat'),'utf8');
  const rows=read(dir,'rows').observations;
  return {linked,owner,indices,pairs,outputs:rows.reduce((n,r)=>n+r.columns*r.rows,0),
    scales:identity([read(dir,'scales'),read(dir,'shared')]),instructions:identity(wat)};
}

async function seal(dir,name,plan,action){
  if(action==='issue'){
    const file=join(dir,name+'.json');
    assert(!existsSync(file));
    writeRecord(file,await issue(plan));
  }
  return check(plan,read(dir,name));
}
export async function protocol(dir,action){
  const owner=binding(dir);
  const tests=read(dir,'numerical');
  assert.deepEqual(tests.owner,owner);
  assert.deepEqual(read(dir,'owner'),owner);
  const proof=read(dir,'composition');
  const plan=graph([
    ['domain',[],{volume,prior:prior.wasmSha256,code:sources(files)}],
    ['addresses',['domain'],proof.addresses],
    ['translation',['domain'],read(dir,'affine-dot')],
    ['shared',['addresses','translation'],{proof,tests,images:read(dir,'images')}],
    ['observation',['shared'],{tasks,phases,clocks}]
  ]);
  if(action==='issue'){
    assert(!existsSync(join(dir,'forward-candidate-prefill.json')));
    assert.deepEqual(tests,await inspect(dir));
  }
  return seal(dir,'protocol',plan,action);
}
export async function verify(dir,action){
  const agreement=await protocol(dir);
  const lifecycle=read(dir,'check-candidate-lifecycle');
  history(lifecycle);
  const errors=['damage','gap'].map(task=>{
    const r=read(dir,'check-candidate-'+task);
    assert.deepEqual(r,read('prism/headers',task));
    return r;
  });
  const {rows,ledger,price}=comparison(dir);
  const decision={...price,ledger,selected:price.gate.eligible?binding(dir).wasm:prior.wasmSha256};
  const plan=graph([
    ['protocol',[],agreement],
    ['integrity',['protocol'],{errors,lifecycle}],
    ['demand',['protocol'],{rows,ledger}],
    ['selection',['integrity','demand'],decision]
  ]);
  const receipt=await seal(dir,'equivalence',plan,action);
  if(action==='issue')writeRecord(join(dir,'decision.json'),decision);
  assert.deepEqual(read(dir,'decision'),decision);
  return receipt;
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  if(mode==='numerical'){
    const tests=await inspect(dir);
    writeRecord(join(dir,'owner.json'),tests.owner);
    writeRecord(join(dir,'numerical.json'),tests);
    console.log(tests);
  }else if(mode==='commit')console.log(await protocol(dir,'issue'));
  else console.log(await verify(dir,mode));
}
