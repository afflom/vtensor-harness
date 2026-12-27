// Check a private compiled worker against the sealed native evidence. This
// is a numerical run with multiple requests, separate from the cold timings.
import {probeBrowser} from './probe-browser.mjs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import ref from '../prism/verification.json' with {type:'json'};

const build=resolve(process.argv[2]);
const artifact=readFileSync(join(build,'esm/wasm/wllama.wasm'));
const {output,unused,roles}=await probeBrowser({
  build, artifact, vector:ref.vector, trial:ref.control.vector, tokens:ref.coding.prompt,
});
assert.deepEqual(unused,[]);
assert.deepEqual(output.activation,ref.providers.browser);
const scores={};
for (const [key,expected] of Object.entries({
  ...Object.fromEntries(Object.entries(ref.scenarios).map(([k,v])=>[k,v.scores])),
  reference:ref.reference, trial:ref.control.scores, prefill:ref.coding.native,
})) {
  const {result,receipt}=output[key];
  const actual=result.choices[0].logprobs.content.map(row=>
    [row.id,row.top_logprobs.map(t=>[t.id,t.logprob])]);
  assert.deepEqual(actual,expected);
  assert.equal(receipt.costs.unconfirmed,0);
  assert.equal(receipt.costs.poolPressure,0);
  if (ref.scenarios[key]) assert.equal(receipt.usage.cached,ref.scenarios[key].cached);
  else assert.equal(receipt.usage.cached,0);
  scores[key]={positions:actual.length,usage:receipt.usage,
    sha256:createHash('sha256').update(JSON.stringify(actual)).digest('hex')};
}
console.log(JSON.stringify({modelKappa:ref.modelKappa,weights:ref.weights,roles,
  wasmSha256:createHash('sha256').update(artifact).digest('hex'),scores},null,2));
