// Time the two generated workers outside the observer. Both use the same
// released numerical image, reader and transfer configuration.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {replace} from '../ready/lower.mjs';
import {build} from './lower.mjs';
import {price} from './price.mjs';
const [work,arm]=process.argv.slice(2);
const control=join(work,'control');
const owner=JSON.parse(readFileSync(join(work,'results/owner.json')));
const {output,proof}=await build(control,price);
assert.deepEqual(proof,owner.worker);
assert(!output.includes('prismLedger'));
if(arm==='candidate')assert.equal(readFileSync(join(work,arm,'esm/index.js'),'utf8'),output);
const trial=new URL('../cover/trial.mjs?occupancy',import.meta.url);
let seen=false;
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==trial.href)return r;
  seen=true;
  const s=replace(Buffer.from(r.source).toString(),'worker(build),prior.worker','worker(build),candidate?binding.worker:prior.worker');
  return {...r,source:replace(s,'"routeCoefficients",','"rankOffers","rankPublishes","rankHits","rankClaimBytes","rankReleaseBytes","rankIncomplete","rankDisplacedBytes","rankSourceBytesAvoided","rankPlanningMicros","routeCoefficients",')};
}});
await import('../coefficient-grant/probe.mjs').finally(()=>hook.deregister());
assert(seen);
