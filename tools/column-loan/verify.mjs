import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {admit} from './admit.mjs';
import {lower} from './lower.mjs';
import {read} from '../headers/verify.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
const {numerical}=await import('../platform/numerical-trial.mjs');
const {boundary}=await import('../residual/verify.mjs');
const {inspect,exposure}=await import('./inspect.mjs');

const inputs=['prism/obligations/column-loan.mjs','prism/obligations/support.mjs','prism/obligations/evaluate.mjs',
  'prism/obligations/factor-cost.mjs','tools/affine-dot/qualify.sh','tools/linear-use/build.sh',
  'tools/linear-use/linked.mjs','tools/linear-use/inspect.sh','tools/linear-use/meter.mjs',
  'tools/linear-use/verify.mjs','tools/linear-use/scales.mjs','tools/residual/meter.mjs',
  'tools/residual/verify.mjs','tools/residual/scales.mjs','tools/scaled/rows.mjs',
  'tools/ready/lower.mjs','tools/grid-translation/measure.sh','tools/grid-translation/volume.mjs',
  'tools/column-domain/rows.mjs','tools/strip/inspect.sh','test/browser-column-loan.test.mjs',
  ...['lower.mjs','inspect.mjs','verify.mjs','build.sh','qualify.sh'].map(f=>'tools/column-loan/'+f)];

export function agreement(rows,scales,shared){
  const proof=read('prism/residual','residual');
  const limits=boundary(rows,scales,shared,read('prism/residual','layout'),proof);
  assert.deepEqual(scales.observations,read('prism/residual','scales').observations);
  assert.deepEqual(shared.observations,read('prism/residual','shared').observations);
  assert.equal(rows.providers.length,2);
  assert.deepEqual(rows.providers[0],read('prism/residual','rows').providers[0]);
  let outputs=0;
  for(const {times,columns,rows:n} of rows.observations){
    assert.equal(times.length,rows.providers.length);
    for(const pair of times)assert(pair.length===2&&pair.every(t=>Number.isFinite(t)&&t>0));
    outputs+=columns*n;
  }
  return {limits,outputs};
}
export function realize(dir,create=false){
  const record=read(dir,'program'),rows=read(dir,'rows');
  const scales=read(dir,'scales'),shared=read(dir,'shared'),instructions=read(dir,'instructions');
  const {relation,simd}=lower();
  assert.deepEqual(record,relation);
  const {outputs,limits}=agreement(rows,scales,shared);
  const [base,wasm]=rows.providers.map(p=>p.module);
  assert.equal(base,prior.wasmSha256);
  assert(!read('prism/residual','rows').providers.some(p=>p.module===wasm));
  const wat=readFileSync(join(dir,'compact.wat'),'utf8');
  const sites=inspect(wat,instructions,base,wasm);
  const historical=Object.fromEntries(['prefill','generation'].map(task=>[task,exposure(task,sites)]));
  if(create){
    const file=name=>readFileSync(join(dir,'../wasm/activations/src',name+'.rs'),'utf8');
    assert.equal(file('simd'),simd);
    const program=file('lib');
    const span=program.slice(program.indexOf('unsafe fn visit<'),program.indexOf('// The embedding provider grants'));
    assert.equal(identity(span),record.output);
  }
  return {owner:{base,wasm,worker:prior.worker,relation:identity(record)},
    witness:{record,rows,scales,shared,instructions,sites,historical,outputs,limits}};
}
export const verify=numerical({admit,inputs,realize});
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
