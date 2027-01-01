import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
import {worker} from '../demand/outcomes.mjs';
import {replace} from '../ready/lower.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import reference from '../../prism/verification.json' with {type:'json'};
import baseline from '../../prism/joins/lifecycle.json' with {type:'json'};
import {clocks} from './phase.mjs';

const [work,out]=process.argv.slice(2);
const url=new URL('../probe-browser.mjs?phase',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const result=next(path,ctx);
  if(path!==url.href)return result;
  let source=Buffer.from(result.source).toString();
  source=replace(source,'if (profile) return { prefill: await run({ prompt: tokens, cache_prompt: false }), activation };',
    'if (profile) return { prefill: await run(trial), activation };');
  return {...result,source:source.replaceAll('const lease = reader.grant(','const lease = await reader.grant(')};
}});
const {probeBrowser}=await import(url).finally(()=>hook.deregister());
const {vector,coding:{prompt},control}=reference;
const results=[];
for(const [name,trial] of [['prefill',{prompt,cache_prompt:false}],['trial',control.vector]]){
  for(const variant of ['control','candidate','candidate','control']){
    const build=join(work,'clock-'+variant),artifact=readFileSync(join(build,'esm/wasm/wllama.wasm'));
    const {binding,proof}=JSON.parse(readFileSync(join(build,'pins.json')));
    assert.deepEqual(worker(build),proof);
    const {output,unused}=await probeBrowser({build,artifact,vector,trial,trace(){}});
    assert.deepEqual(unused,[]);
    const {elapsedMs,result,receipt}=output.prefill;
    assert.equal(receipt.modelKappa,reference.modelKappa);
    assert.equal(receipt.costs.unconfirmed,0);
    const scores=result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
    assert.deepEqual(scores,baseline.runs[name].scores);
    assert.deepEqual(receipt.usage,baseline.runs[name].usage);
    const fields=[...Object.values(clocks),'transportWaitMicros','sourceBytes','runtimePeakBytes','transportPeakBytes',
      'routeMacs','routeCoefficients','transportColumns','transportProducts','rankOffers','rankPublishes',
      'rankHits','rankIncomplete','rankReads','rankSourceBytesAvoided','rankClaimBytes','rankReleaseBytes',
      'rankPlanningMicros','rankDisplacedBytes','poolRetiredBytes'];
    const costs={};
    for(const key of fields){
      const value=receipt.costs[key];
      assert(Number.isSafeInteger(value)&&value>=0,key);
      costs[key]=value;
    }
    results.push({variant,name,worker:proof,wasmSha256:createHash('sha256').update(artifact).digest('hex'),
      binding:identity(binding),scores,usage:receipt.usage,elapsedMs,costs});
    writeRecord(out,results);
  }
}
