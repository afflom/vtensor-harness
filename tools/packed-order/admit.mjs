import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {receiver} from '../platform/receiver.mjs';
import {qualify} from '../publication-cut/review.mjs';
import {contract} from './policy.mjs';
import {read,sources} from '../headers/verify.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};

export const path='prism/packed-order';
import {exposure} from '../platform/exposure.mjs';
export function affected(diagnostic){
  const sites=read('prism/coefficient-grant','schedule').charges.map(({name})=>{
    const codec=name.slice('prism_'.length);
    return {component:'dispatch',name:'MUL_MAT/'+codec.slice(0,-1)+codec.slice(-1).toUpperCase()};
  });
  return exposure(diagnostic,sites);
}
const binding=receiver(path,contract,p=>{
  const t=p.publicationCut;
  assert(p.trial.current&&p.transportCredit.selected===prior.worker.workerSha256);
  assert.equal(t.selected.workerSha256,prior.worker.workerSha256);
  assert.equal(t.wasm,prior.wasmSha256);
  assert(p.targets.some(t=>t.api===contract.target.api&&t.model===prior.worker.modelKappa));
  const code=sources(['tools/platform/receiver.mjs','tools/platform/propose.mjs',
    'tools/packed-order/policy.mjs','tools/packed-order/admit.mjs','prism/obligations/proposal.mjs',
    'prism/obligations/resolution.mjs']);
  return {
    platform:[p.platform,p.sharedStandards,code],
    release:[p.installed.receipt,p.shell.receipt,t.receipt,prior.worker,prior.wasmSha256],
    coordinates:[read('prism/interleave','coordinates'),sources(['tools/interleave/lower.mjs'])],
    codec:[read('prism/coefficient-grant','schedule'),sources(['prism/products/rows.rs'])],
    scale:[read('prism/coefficient-grant','oracle'),sources(['tools/coefficient-grant/oracle.mjs'])],
    consumer:sources(['pages/activations/src/lib.rs','tools/coefficient-grant/lower.mjs']),
    domain:read('prism/coefficient-grant','rows'),
    oracle:['prefill','stream'].map(task=>read('prism/ordered',task)),
    rejection:read('prism/linear-use','withdraw'),
    clock:[affected(p.diagnostic),t.intervals,sources(['tools/platform/exposure.mjs'])],
    capacity:[t.observations,sources(['tools/platform/numerical-trial.mjs','tools/proof-owner/verify.mjs'])]
  };
});
export const application=binding.application;
export async function admit(action,platform){
  return binding.admit(platform??await qualify(f=>JSON.parse(readFileSync(f))),action);
}
if(import.meta.main)console.log(await admit(process.argv[2]));
