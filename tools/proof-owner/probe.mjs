// Keep the existing real-image probe. Recompute the full worker source
// against the control before accepting any difference in executable identity.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {replace} from '../ready/lower.mjs';
import {build as residual} from './lower.mjs';
import {build as placement} from './placement.mjs';
import {proofOwner,placementOwner} from '../../prism/obligations/proof-owner.mjs';
const [work,arm]=process.argv.slice(2);
const moduleAt=a=>readFileSync(join(work,a,'esm/index.js'),'utf8');
const expected=JSON.parse(readFileSync(join(work,'results/owner.json')));
const compilers=new Map([[JSON.stringify(proofOwner().key),residual],
  [JSON.stringify([proofOwner().key,placementOwner().key]),placement]]);
const build=compilers.get(JSON.stringify(expected.relation));
assert(build,'Unknown worker relation');
const {binding,output}=await build(moduleAt('control'));
assert.deepEqual(binding,expected);
if(arm==='candidate')assert.equal(moduleAt(arm),output);
const url=new URL('../occupancy/probe.mjs',import.meta.url);
let installed=false;
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  let s=Buffer.from(r.source).toString();
  const start=s.indexOf('  edit("import {lower}');
  const end=s.indexOf("  edit('const ready=",start);
  assert(start>0&&end>start);
  s=s.slice(0,start)+`  edit("import {lower} from './site.mjs';",'');
  edit("const {compiled,binding}=candidate?lower(original,read('layout'),read('cover')):{compiled:original,binding:prior.binding};",
    "const compiled=original,binding=candidate?read('owner'):prior.binding;");
  edit("assert.deepEqual(worker(build),prior.worker);","assert.deepEqual(worker(build),candidate?binding.worker:prior.worker);");
`+s.slice(end);
  s=replace(s,'["proofLanes",','["proofJobs","sharedProofJobs","sharedProofBytes","peerViews","peerViewBytes","localUniqueBytes","localBytes","poolPlanMicros","poolRetiredBytes","proofLanes",');
  installed=true;
  return {...r,source:s};
}});
await import('../occupancy/probe.mjs').finally(()=>hook.deregister());
assert(installed);
