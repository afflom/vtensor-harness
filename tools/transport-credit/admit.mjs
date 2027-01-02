import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {receiver} from '../platform/receiver.mjs';
import {installed} from '../reader-join/installed.mjs';
import {contract} from './policy.mjs';
import {read,sources} from '../headers/verify.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};

export const path='prism/transport-credit';
const binding=receiver(path,contract,p=>{
  assert(p.trial.current);
  assert.equal(p.trial.selected,prior.worker.workerSha256);
  assert.equal(p.readerJoin.selected,prior.wasmSha256);
  assert(p.targets.some(t=>t.api===contract.target.api&&t.model===prior.worker.modelKappa));
  const code=sources(['tools/platform/receiver.mjs','tools/platform/propose.mjs','tools/transport-credit/policy.mjs',
    'tools/transport-credit/admit.mjs','prism/obligations/proposal.mjs','prism/obligations/resolution.mjs']);
  const {result,costs}=p.diagnostic;
  const intervals=Object.fromEntries(Object.entries(costs).map(([phase,{components}])=>
    [phase,components.gather.MUL_MAT_ID]));
  assert(Object.values(intervals).every(us=>Number.isSafeInteger(us)&&us>0));
  return {
    platform:[p.platform,p.sharedStandards,code],
    release:[p.installed.receipt,p.shell.receipt,prior.worker,prior.wasmSha256],
    route:[read('prism/dispatch','binding').input,sources(['pages/route.patch','src/prism/route-frontier.mjs'])],
    authority:[prior.binding.operand,sources(['tools/settle/lower.mjs','src/prism/gather.mjs','tools/view-owner/lower.mjs'])],
    grant:sources(['tools/ready/transport.mjs','tools/ready/lower.mjs','src/prism/join-cost.mjs']),
    ingress:sources(['tools/pins/ingress.mjs','tools/pins/owner.mjs','src/prism/residency.mjs']),
    dependency:sources(['tools/critical/lower.mjs','prism/obligations/demand.mjs','prism/obligations/overlap.mjs']),
    withdrawal:read('prism/linear-use','withdraw'),
    oracle:['prefill','stream'].map(task=>read('prism/ordered',task)),
    cost:[result,intervals,p.readerJoin.observations],
    comparison:[p.readerJoin.receipt,sources(['tools/proof-owner/protocol.mjs','tools/proof-owner/verify.mjs',
      'tools/column-domain/resolve.mjs','tools/column-domain/settle.mjs'])]
  };
});
export const application=binding.application;
export async function admit(action,platform){
  return binding.admit(platform??await installed(f=>JSON.parse(readFileSync(f))),action);
}
if(import.meta.main)console.log(await admit(process.argv[2]));
