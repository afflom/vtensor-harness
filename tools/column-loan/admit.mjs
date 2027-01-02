import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {receiver} from '../platform/receiver.mjs';
import {exposure} from '../platform/exposure.mjs';
import {qualify} from '../radix-support/review.mjs';
import {contract} from './policy.mjs';
import {read,sources} from '../headers/verify.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};

export const path='prism/column-loan';
export function affected(diagnostic){
  const calls=['MUL_MAT_ID'];
  return exposure(diagnostic,calls.map(name=>({component:'dispatch',name})));
}
const binding=receiver(path,contract,p=>{
  const {radixSupport:t}=p;
  assert(p.trial.current&&p.transportCredit.selected===prior.worker.workerSha256&&t.selected===prior.wasmSha256);
  assert(p.targets.some(t=>t.api===contract.target.api&&t.model===prior.worker.modelKappa));
  const code=sources(['tools/platform/receiver.mjs','tools/platform/propose.mjs','tools/platform/exposure.mjs',
    'tools/column-loan/policy.mjs','tools/column-loan/admit.mjs','prism/obligations/proposal.mjs',
    'prism/obligations/resolution.mjs']);
  return {
    platform:[p.platform,p.sharedStandards,code],
    release:[p.installed.receipt,p.shell.receipt,prior.worker,prior.wasmSha256],
    incidence: ['prefill','generation'].map(task=>read('prism/linear-use','exposure-'+task)),
    scope:[read('prism/linear-use','projection'),sources(['prism/obligations/linear.mjs'])],
    integer:[read('prism/residual','residual'),sources(['tools/residual/lower.mjs','tools/scaled/lower.mjs'])],
    lifetime:sources(['tools/linear-use/lower.mjs','tools/packed-simd.rs']),
    columns:read('prism/linear-use','scope'),
    reference:[read('prism/residual','rows'),read('prism/residual','shared')],
    rejection:read('prism/residual','scales'),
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
