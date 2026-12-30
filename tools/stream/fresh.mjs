// Compare release modules with the same worker, same checkpoint reader,
// complete uncached request and independent numerical oracle.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {probeBrowser} from '../probe-browser.mjs';
import reference from '../../prism/verification.json' with {type:'json'};
const [tree,...artifacts]=process.argv.slice(2);
assert(artifacts.length>1);
const {vector,coding:{prompt:tokens,native}}=reference;
for(const path of artifacts){
  const artifact=readFileSync(path);
  const {output,unused}=await probeBrowser({build:resolve(tree),artifact,vector,tokens,trace(){}});
  assert.deepEqual(unused,[]);
  const {result,elapsedMs,receipt}=output.prefill;
  assert.equal(receipt.usage.cached,0);
  assert.equal(receipt.usage.prefill,tokens.length);
  assert.equal(receipt.costs.unconfirmed,0);
  const scores=result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
  assert.deepEqual(scores,native);
  console.log(JSON.stringify({wasmSha256:createHash('sha256').update(artifact).digest('hex'),
    workers:output.activation.workers,elapsedMs,sourceBytes:receipt.costs.sourceBytes,usage:receipt.usage}));
}
