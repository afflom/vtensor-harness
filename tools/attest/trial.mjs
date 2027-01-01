import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {worker} from '../demand/outcomes.mjs';
import {deployed} from '../equations/verify.mjs';
import reference from '../../prism/verification.json' with {type:'json'};
import release from '../../prism/components/browser.json' with {type:'json'};
const probe=new URL('../probe-browser.mjs?attestation',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==probe.href)return r;
  const s=Buffer.from(r.source).toString();
  const match='const lease = reader.grant(';
  assert(s.includes(match));
  return {...r,source:s.replaceAll(match,'const lease = await reader.grant(')};
}});
const {probeBrowser}=await import(probe).finally(()=>hook.deregister());
const [control,candidate]=process.argv.slice(2).map(s=>resolve(s));
const artifact=deployed();
const {vector,coding:{prompt:tokens,native}}=reference;
assert.deepEqual(worker(control),release.worker);
assert.notEqual(worker(candidate).workerSha256,release.worker.workerSha256);
for(const build of [candidate,control,control,candidate]){
  const start=performance.now();
  const {output,unused}=await probeBrowser({build,artifact,vector,tokens,trace(message){
    if(/qtest|[Ee]rror|[Ff]ail/.test(message))console.error(new Date().toISOString(),message.slice(0,200));
  }});
  const wallMs=performance.now()-start;
  assert.deepEqual(unused,[]);
  const {receipt,elapsedMs,result}=output.prefill;
  const scores=result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
  assert.deepEqual(scores,native);
  assert.equal(receipt.modelKappa,reference.modelKappa);
  assert.deepEqual(receipt.usage,release.runs.prefill.usage);
  assert.equal(receipt.costs.unconfirmed,0);
  const {sourceBytes,localMicros,hashMicros,leafReads,firstVerifyBytes,firstInstallBytes,transportPeakBytes,verificationBytes}=receipt.costs;
  console.log(JSON.stringify({module:worker(build).moduleSha256,workers:output.activation.workers,wallMs,elapsedMs,
    usage:receipt.usage,sourceBytes,localMicros,hashMicros,leafReads,firstVerifyBytes,firstInstallBytes,transportPeakBytes,verificationBytes,scores}));
}
