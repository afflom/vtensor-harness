// Specialize the existing offline probe at the numerical program port.
// The worker and the JS grant, splitter and loader are the released ones.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {replace} from '../ready/lower.mjs';
const url=new URL('../occupancy/probe.mjs',import.meta.url);
let installed=false;
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  let s=Buffer.from(r.source).toString();
  s=replace(s,"import {lower} from '../occupancy/lower.mjs';",'');
  s=replace(s,"const {result:reader,binding}=lower(original['weight-reader']);const compiled=candidate?{...original,'weight-reader':reader}:original;",
    "const compiled=original,binding=candidate?read('owner'):prior.binding;");
  s=replace(s,"  edit('const ready=performance.now();',",
    `  edit("digest('hex'),prior.wasmSha256);","digest('hex'),candidate?binding.wasm:prior.wasmSha256);");
  edit('const ready=performance.now();',`);
  s=replace(s,'["proofLanes",','["sharedProofJobs","sharedProofBytes","peerViews","peerViewBytes","localUniqueBytes","localBytes","poolPlanMicros","poolRetiredBytes","proofLanes",');
  installed=true;
  return {...r,source:s};
}});
await import(url).finally(()=>hook.deregister());
assert(installed);
