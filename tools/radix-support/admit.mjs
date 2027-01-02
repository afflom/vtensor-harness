import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {receiver} from '../platform/receiver.mjs';
import {exposure} from '../platform/exposure.mjs';
import {qualify} from '../transport-credit/review.mjs';
import {contract} from './policy.mjs';
import {read,sources} from '../headers/verify.mjs';
import {geometry} from '../../native/subwords/lower.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};

export const path='prism/radix-support';
export function affected(diagnostic){
  const calls=['GATED_DELTA_NET','LIGHTNING_INDEXER'];
  return exposure(diagnostic,calls.map(name=>({component:'dispatch',name})));
}
const binding=receiver(path,contract,p=>{
  const {transportCredit:t}=p;
  assert(p.trial.current&&t.selected===prior.worker.workerSha256&&t.wasm===prior.wasmSha256);
  assert(p.targets.some(t=>t.api===contract.target.api&&t.model===prior.worker.modelKappa));
  const code=sources(['tools/platform/receiver.mjs','tools/platform/propose.mjs','tools/platform/exposure.mjs',
    'tools/radix-support/policy.mjs','tools/radix-support/admit.mjs','prism/obligations/proposal.mjs',
    'prism/obligations/resolution.mjs']);
  const {browser}=read('prism/subwords','numerical');
  const {program}=read('prism/factors','contractions').browser;
  assert.deepEqual(geometry(),browser.layout);
  assert.equal(program.law,browser.reducer);
  return {
    platform:[p.platform,p.sharedStandards,code],
    release:[p.installed.receipt,p.shell.receipt,prior.worker,prior.wasmSha256],
    producer:[program,sources(['native/factors/lower.mjs','native/stream/pass.rs','native/lanes/pass.rs'])],
    coordinates:[browser,sources(['native/subwords/lower.mjs','prism/products/radix.rs'])],
    extent:[geometry(),read('prism/occupied','exposure'),read('prism/occupied','demand')],
    consumer:sources(['pages/delta.patch','pages/activations/src/lib.rs','tools/browser-factors.patch']),
    reference:['prefill','stream'].map(task=>read('prism/ordered',task)),
    rejection:sources(['tools/lanes/rejection.mjs','tools/subwords/edges.rs','tools/occupied/linked.mjs']),
    clocks:affected(p.diagnostic),
    paired:[t.receipt,sources(['tools/proof-owner/protocol.mjs','tools/proof-owner/verify.mjs',
      'tools/column-domain/resolve.mjs','tools/column-domain/settle.mjs'])]
  };
});
export const application=binding.application;
export async function admit(action,platform){
  return binding.admit(platform??await qualify(f=>JSON.parse(readFileSync(f))),action);
}
if(import.meta.main)console.log(await admit(process.argv[2]));
