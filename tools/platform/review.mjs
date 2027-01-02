// Join independently replayable receipts. Never turn a historical
// timing into evidence for a different implementation or use a local draft
// as input to the public peer review.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verify as verifyPlatform} from './verify.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {qualify} from '../debt/bound.mjs';

const local=file=>JSON.parse(readFileSync(file));
export async function preflight(read=local){
  function replay(file){
    const published=read(file);
    assert.deepEqual(published,local(file),file);
    return published;
  }
  const {targets,sharedStandards,operations,image,profile}=replay('prism/platform/binding.json');
  const {selected,gate,results}=replay('prism/debt/decision.json');
  const disclosed=replay('prism/debt/bounds.json');
  const {address,files,manifest}=replay('prism/shell/compiled.json');
  assert.equal(identity(replay('prism/shell/site.json')),image.site,'different browser image');
  const platform=await verifyPlatform();
  const {replay:verifyShell}=await import('../shell/verify.mjs');
  const receipt=await verifyShell('prism/shell');
  const {verify}=await import('../debt/verify.mjs');
  const comparison=await verify('prism/debt');
  assert.deepEqual(disclosed,qualify('prism/debt'));
  const current=image.worker===selected.workerSha256 && targets.some(t=>t.model===selected.modelKappa);
  return {platform,profile,sharedStandards,shell:{address,files,manifest,receipt},
    targets:targets.map(({api,model,masks})=>({api,model,masks})),
    withdrawalChecks:Object.values(operations).reduce((n,o)=>n+o.withdrawals,0),
    trial:{comparison,current,selected: selected.workerSha256,eligible:gate.eligible,
      failed:gate.missing,means:results.combined.endpoints},
    offlineOnly:disclosed};
}
if(import.meta.main)console.log(JSON.stringify(await preflight(),null,2));
