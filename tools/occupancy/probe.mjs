// Exercise the selected package through the same release probe and the
// checkpointStages lifetime used by the chat application.
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import assert from 'node:assert/strict';
const url=new URL('../cover/trial.mjs?occupancy',import.meta.url);
const [,arm,task,,folder]=process.argv.slice(2);
assert(['control','candidate'].includes(arm)&&folder&&['prefill','stream','gap','damage','lifecycle'].includes(task));
let installed=false;
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  let s=Buffer.from(r.source).toString();
  const edit=(a,b)=>{s=replace(s,a,b);};
  edit("import {lower} from './site.mjs';","import {lower} from '../occupancy/lower.mjs';");
  edit("const {compiled,binding}=candidate?lower(original,read('layout'),read('cover')):{compiled:original,binding:prior.binding};",
    "const {result:reader,binding}=lower(original['weight-reader']);const compiled=candidate?{...original,'weight-reader':reader}:original;");
  edit('const ready=performance.now();','const ready=performance.now();if(w.getNumThreads()!==activation.workers)throw Error("Effective team differs");');
  edit("const times={mountMs:","const times={routing:plan.routingWidth,available:activation.available,provider:activation.providerKappa,mountMs:");
  edit('["routeMacs",','["proofLanes","concurrentProofJobs","demandProofJobs","proofReturns","proofTransfers","operandShares","operandPins","operandDrains","routeMacs",');
  edit('sourceBytes:receipt.costs.sourceBytes','sourceBytes:receipt.costs.sourceBytes,routeMacs:receipt.costs.routeMacs,columns:receipt.costs.transportColumns');
  edit("const settle=candidate?'reader.settleFixed()':'0';","const settle='0';");
  edit("const {output}=read('layout');","const {output}=JSON.parse(readFileSync('prism/cover/layout.json'));");
  edit('return {...r,source:s};',`
    edit("'/gguf.mjs': 'check-gguf.mjs',","'/stages.mjs':'examples/main/.build/ui/apps/chat/src/lib/wllama/checkpoint-stages.mjs','/gguf.mjs':'check-gguf.mjs',");
    edit('const plan=await planPages(snapshot,gguf);',"const {checkpointStages}=await import('./stages.mjs');const stages=checkpointStages(gguf,planPages,prepareWeights)(snapshot);const plan=await stages.pages();");
    edit('const weights = await prepareWeights(snapshot, gguf);','const weights=await stages.weights();');
    return {...r,source:s};`);
  installed=true;
  return {...r,source:s};
}});
await import(url).finally(()=>hook.deregister());
assert(installed);
