// Only released fixtures, using the normal WASM loader and application
// worker. Files are supplied locally by the existing release harness.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {probeBrowser} from '../probe-browser.mjs';
import {verifyModule} from '../worker-identity.mjs';
import reference from '../../prism/verification.json' with {type:'json'};
import baseline from '../../prism/lanes/browser.json' with {type:'json'};

const [tree,...paths]=process.argv.slice(2);
const {modelKappa,vector,coding:{prompt:tokens,native}}=reference;
const build=resolve(tree);
const worker=verifyModule(build,modelKappa);
assert.deepEqual(worker,baseline.worker);
const select=costs=>Object.fromEntries(['sourceBytes','rankOffers','rankPublishes','rankHits','rankReads','rankIncomplete',
    'leafReads','hashMicros','localMicros','waitMicros'].map(key=>[key,costs[key]]));
for(const path of paths){
  const artifact=readFileSync(path);
  const {output,unused}=await probeBrowser({build,artifact,vector,tokens,trace(){}});
  assert.deepEqual(unused,[]);
  const {result,elapsedMs,receipt}=output.prefill;
  assert.equal(receipt.modelKappa,modelKappa);
  assert.equal(receipt.usage.cached,0);
  assert.equal(receipt.usage.prefill,tokens.length);
  assert.equal(receipt.costs.unconfirmed,0);
  const scores=result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
  assert.deepEqual(scores,native);
  const costs=select(receipt.costs);
  console.log(JSON.stringify({wasmSha256:createHash('sha256').update(artifact).digest('hex'),
    workers:output.activation.workers,elapsedMs,scores,usage:receipt.usage,costs}));
}

// Use the release's full conversation, including a genuine prefix extension
// and a new uncached prompt in a provider with prior routing observations.
if(!paths.length){
  const artifact=readFileSync(resolve(build,'esm/wasm/wllama.wasm'));
  const {output,unused}=await probeBrowser({build,artifact,vector,trial:reference.control.vector,tokens});
  assert.deepEqual(unused,[]);
  const runs={};
  for(const [name,control] of Object.entries(baseline.runs)){
    const {result,elapsedMs,receipt:{costs,usage,modelKappa:key}}=output[name];
    assert.equal(key,modelKappa);
    assert.equal(costs.unconfirmed,0);
    const scores=result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
    assert.deepEqual(scores,control.scores);
    assert.deepEqual(usage,control.usage);
    runs[name]={usage,elapsedMs,scores,costs:select(costs)};
  }
  console.log(JSON.stringify({wasmSha256:createHash('sha256').update(artifact).digest('hex'),
    workers:output.activation.workers,runs}));
}
