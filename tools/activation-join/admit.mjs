import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {receiver} from '../platform/receiver.mjs';
import {qualify} from '../column-loan/review.mjs';
import {contract} from './policy.mjs';
import {read,sources} from '../headers/verify.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
const {verifyCover}=await import('../cover/compile.mjs');

export const path='prism/activation-join';
const binding=receiver(path,contract,p=>{
  const {columnLoan:t}=p;
  assert(p.trial.current&&p.transportCredit.selected===prior.worker.workerSha256&&t.selected===prior.wasmSha256);
  assert(p.targets.some(t=>t.api===contract.target.api&&t.model===prior.worker.modelKappa));
  const layout=read('prism/cover','layout'),proof=read('prism/cover','cover');
  const volume=read('prism/volume','pin');
  assert.equal(volume.root,layout.root);
  assert.equal(verifyCover(layout,proof),proof.key);
  const code=sources(['tools/platform/receiver.mjs','tools/platform/propose.mjs',
    'tools/activation-join/policy.mjs','tools/activation-join/admit.mjs','prism/obligations/proposal.mjs',
    'prism/obligations/resolution.mjs']);
  return {
    platform:[p.platform,p.sharedStandards,code],
    release:[p.installed.receipt,p.shell.receipt,prior.worker,prior.wasmSha256],
    volume:[volume,read('prism/cover','grant'),sources(['src/prism/volume.mjs','src/prism/physical-view.mjs'])],
    layout:[layout,sources(['prism/obligations/pitch.mjs','tools/pitch/lower.mjs','pages/shards.mjs'])],
    proof:[proof,read('prism/cover','equivalence'),sources(['prism/obligations/cover.mjs','tools/cover/compile.mjs'])],
    families:[read('prism/volume-grant','owner'),read('prism/volume-grant','equivalence'),
      sources(['tools/volume-grant/site.mjs','prism/obligations/family-grant.mjs'])],
    receiver:sources(['tools/cover/barrier.mjs','tools/cover/site.mjs','tools/loader/directory.mjs']),
    columns:[t.receipt,t.wasm,t.sites,t.limits,t.historical],
    reference:['prefill','stream'].map(k=>read('prism/ordered',k)),
    clocks:[t.observations,t.failed,read('prism/volume-grant','release'),sources([
      'tools/proof-owner/verify.mjs','tools/occupancy/verify.mjs','tools/column-domain/resolve.mjs'])]
  };
});
export const application=binding.application;
export async function admit(action,platform){
  return binding.admit(platform??await qualify(f=>JSON.parse(readFileSync(f))),action);
}
if(import.meta.main)console.log(await admit(process.argv[2]));
