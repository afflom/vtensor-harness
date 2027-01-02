import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {receiver} from '../platform/receiver.mjs';
import {qualify} from '../activation-join/review.mjs';
import {contract} from './policy.mjs';
import {read,sources} from '../headers/verify.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};

export const path='prism/publication-cut';
const binding=receiver(path,contract,p=>{
  const t=p.activationJoin;
  assert(p.trial.current&&p.transportCredit.selected===prior.worker.workerSha256);
  assert.equal(t.selected,read('prism/shell','compiled').address);
  assert(p.targets.some(t=>t.api===contract.target.api&&t.model===prior.worker.modelKappa));
  const code=sources(['tools/platform/receiver.mjs','tools/platform/propose.mjs',
    'tools/publication-cut/policy.mjs','tools/publication-cut/admit.mjs','prism/obligations/proposal.mjs',
    'prism/obligations/resolution.mjs']);
  return {
    platform:[p.platform,p.sharedStandards,code],
    release:[p.installed.receipt,p.shell.receipt,t.receipt,prior.worker,prior.wasmSha256],
    route:[read('prism/dispatch','binding').input,sources(['pages/route.patch','src/prism/route-frontier.mjs'])],
    domain:sources(['tools/critical/lower.mjs','prism/obligations/demand.mjs','tools/ready/transport.mjs']),
    producer:sources(['tools/pins/lane.mjs','tools/handoff/clock.mjs','src/prism/payload.mjs']),
    ingress:sources(['tools/pins/ingress.mjs','tools/pins/owner.mjs','src/prism/residency.mjs']),
    consumer:[prior.binding.operand,sources(['tools/settle/lower.mjs','src/prism/gather.mjs','tools/view-owner/lower.mjs'])],
    clock:[p.diagnostic.result,t.timelines,sources(['tools/leaf-join/phase.mjs','prism/obligations/elapsed.mjs'])],
    support:sources(['prism/obligations/support.mjs','prism/obligations/evaluate.mjs','tools/joins/relations.mjs']),
    capacity:[t.observations,sources(['prism/obligations/proof-ledger.mjs','tools/proof-owner/verify.mjs'])],
    oracle:['prefill','stream'].map(task=>read('prism/ordered',task))
  };
});
export const application=binding.application;
export async function admit(action,platform){
  return binding.admit(platform??await qualify(f=>JSON.parse(readFileSync(f))),action);
}
if(import.meta.main)console.log(await admit(process.argv[2]));
