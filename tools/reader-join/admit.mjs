import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {receiver} from '../platform/receiver.mjs';
import {qualify} from '../scoped-operand/review.mjs';
import {contract} from './policy.mjs';
import {read,sources} from '../headers/verify.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};

export const path='prism/reader-join';
const binding=receiver(path,contract,p=>{
  assert(p.trial.current);
  assert.equal(p.trial.selected,prior.worker.workerSha256);
  assert.equal(p.scopedTrial.selected,prior.wasmSha256);
  assert(p.targets.some(t=>t.api===contract.target.api&&t.model===prior.worker.modelKappa));
  const code=sources(['tools/platform/receiver.mjs','tools/platform/propose.mjs','tools/reader-join/policy.mjs',
    'tools/reader-join/admit.mjs','prism/obligations/proposal.mjs','prism/obligations/resolution.mjs']);
  return {
    platform:[p.platform,p.sharedStandards,code],
    release:[p.shell.receipt,prior.worker,prior.wasmSha256,read('prism/graph-cost','dispatch').input],
    route:[read('prism/dispatch','binding').input,sources(['pages/route.patch'])],
    storage:[read('prism/linear-use','projection'),sources(['pages/gather.patch','pages/paging.patch'])],
    arrival:sources(['pages/barrier.patch']),
    reader:[prior.binding.operand,sources(['tools/pins/program.mjs'])],
    authority:read('prism/graph-cost','dispatch').calls,
    oracle:['prefill','stream'].map(task=>read('prism/ordered',task)),
    failure:read('prism/linear-use','withdraw'),
    clock:[p.diagnostic.result,p.exposure.receipt],
    comparison:[p.scopedTrial.receipt,sources(['tools/proof-owner/protocol.mjs','tools/proof-owner/verify.mjs',
      'tools/column-domain/resolve.mjs','tools/column-domain/settle.mjs'])]
  };
});
export const application=binding.application;
export async function admit(action,platform){
  return binding.admit(platform??await qualify(f=>JSON.parse(readFileSync(f))),action);
}
if(import.meta.main)console.log(await admit(process.argv[2]));
