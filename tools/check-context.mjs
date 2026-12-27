// Diagnostic with the admitted local checkpoint. This does not exercise Pages discovery.
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { probeBrowser } from './probe-browser.mjs';
import { contextPolicy } from '../src/prism/context.mjs';
import { modelKappa } from '../src/prism/admission.mjs';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';

const build = resolve(process.argv[2]);
const artifact = readFileSync(resolve(build, 'esm/wasm/wllama.wasm'));
const alignment = contextPolicy.prefixAlignment;
const tokens = Array.from({ length: alignment + 1 }, (_, i) => i);
const vector = {prompt:tokens,temperature:0,max_tokens:1,logprobs:5};
async function measure(microBatch) {
  const {output:{prefill},unused} = await probeBrowser({
    build,artifact,vector,tokens,microBatch,trace:()=>{}
  });
  assert.deepEqual(unused,[]);
  const {result, elapsedMs, receipt:{usage,costs}} = prefill;
  assert.equal(usage.prompt,tokens.length);
  assert.equal(usage.generated,1);
  const kv = Object.fromEntries(Object.entries(costs).filter(([key])=>key.startsWith('kv') || key.startsWith('pool')));
  console.error('context',microBatch,JSON.stringify(kv));
  assert.equal(prefill.receipt.modelKappa,modelKappa);
  assert.ok(costs.graphBytes+costs.graphScratchBytes<=costs.graphCapacityBytes);
  return { microBatch, elapsedMs, usage, kv, prediction:result.choices[0].logprobs.content };
}
const paged = await measure(alignment);
const resident = await measure(Math.ceil(tokens.length/alignment)*alignment);
for (const run of [paged,resident]) {
  const {kv}=run;
  assert.ok(kv.kvTransitions && kv.kvHits);
  assert.equal(kv.kvResidentBytes,kv.kvClaimBytes-kv.kvReleaseBytes);
  assert.ok(kv.poolLiveBytes<=kv.poolCapacityBytes);
  assert.ok(kv.kvStoredBytes<=kv.kvReservedBytes);
  assert.equal(kv.kvReadBytes,0);
  assert.equal(kv.kvWriteBytes,0);
}
assert.deepEqual(paged.prediction,resident.prediction);
const wasmSha256=createHash('sha256').update(artifact).digest('hex');
console.log(JSON.stringify({modelKappa,wasmSha256,runtime:kappa(artifact),paged,resident},null,2));
