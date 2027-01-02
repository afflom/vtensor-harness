import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {admit} from './admit.mjs';
import {program,lower} from './lower.mjs';
import {expected} from './mixed.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {read} from '../headers/verify.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
const {numerical}=await import('../platform/numerical-trial.mjs');
const {oracle}=await import('../occupied/verify.mjs');

const inputs=['prism/obligations/radix-support.mjs','prism/obligations/support.mjs','prism/obligations/observation.mjs',
  'prism/obligations/evaluate.mjs','tools/stream/pair.mjs','tools/subwords/edges.rs','tools/lanes/rejection.mjs',
  'tools/affine-dot/qualify.sh','tools/rank-layout/image.mjs','tools/linear-use/build.sh','tools/ready/lower.mjs',
  'test/browser-radix-support.test.mjs',
  ...['verify.mjs','lower.mjs','linked.mjs','build.sh','oracle.sh'].map(f=>'tools/occupied/'+f),
  ...['lower.mjs','mixed.mjs','inspect.mjs','verify.mjs','build.sh','qualify.sh'].map(f=>'tools/radix-support/'+f)];

export function agreement(record,linked,inspection){
  const {result,...proof}=record;
  assert.deepEqual(proof,program().proof);
  const reference=read('prism/occupied','linked');
  const [before,after]=linked.modules;
  assert.equal(linked.modules.length,2);
  assert.deepEqual(before,reference.modules[0]);
  assert.deepEqual(linked.rows,reference.rows);
  assert.equal(before.module,prior.wasmSha256);
  assert(!reference.modules.some(m=>m.module===after.module));
  assert(Number.isSafeInteger(after.bytes)&&after.bytes>0);
  assert.deepEqual(Object.keys(after.probes),Object.keys(before.probes));
  for(const hash of [result,after.module,...Object.values(after.probes)])assert.match(hash,/^[a-f0-9]{64}$/);
  assert.notEqual(result,proof.law);
  const instruction='i'+proof.type.slice(1)+'.ctz';
  assert.equal(inspection.length,2);
  for(const r of inspection)assert(r.instruction===instruction&&Number.isSafeInteger(r.sites)&&r.sites>=0);
  assert(inspection[1].sites>inspection[0].sites);
  return {base:before.module,wasm:after.module,worker:prior.worker,relation:identity(proof),program:result};
}

export function realize(dir,create){
  const record=read(dir,'program'),linked=read(dir,'linked'),inspection=read(dir,'inspection');
  const owner=agreement(record,linked,inspection);
  const mixed=read(dir,'mixed');
  assert.deepEqual(mixed,expected());
  if(create){
    const radix=arm=>readFileSync(join(dir,'../oracle',arm,'radix.rs'),'utf8');
    const regenerated=lower(radix('control'));
    assert.deepEqual(regenerated,{output:radix('source'),record});
    assert.equal(regenerated.output,readFileSync(join(dir,'../wasm/activations/src/radix.rs'),'utf8'));
  }
  return {owner,witness:{record,linked,inspection,mixed,sweep:oracle(dir)}};
}
export const verify=numerical({admit,inputs,realize});
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
