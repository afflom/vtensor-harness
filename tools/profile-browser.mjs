// Measurement only. Both modules must be built with the diagnostic patch.
// Never install a diagnostic artifact over the browser release.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { probeBrowser } from './probe-browser.mjs';
import reference from '../prism/verification.json' with { type:'json' };

const [tree, baseline, candidate] = process.argv.slice(2);
const {vector, coding:{prompt:tokens, native}} = reference;

async function profile(path) {
  const artifact = readFileSync(path);
  const operations = {};
  function trace(message) {
    const match = /\bQPERF (\S+) (\d+) (\d+)\b/.exec(message);
    if (!match) return;
    const [, name, count, micros] = match;
    const total = operations[name] ??= {count:0, micros:0};
    total.count += Number(count);
    total.micros += Number(micros);
  }
  const {output, unused} = await probeBrowser({ build:resolve(tree), artifact, vector, tokens, trace });
  assert.deepEqual(unused, []);
  const {result, elapsedMs, receipt} = output.prefill;
  assert.equal(receipt.usage.cached, 0);
  assert.equal(receipt.usage.prefill, tokens.length);
  assert.equal(receipt.costs.unconfirmed, 0);
  const scores = result.choices[0].logprobs.content.map(t =>
    [t.id,t.top_logprobs.map(p => [p.id,p.logprob])]);
  assert.deepEqual(scores, native);
  assert.ok(operations.MUL_MAT?.count && operations.MUL_MAT_ID?.count);
  return {diagnosticSha256:createHash('sha256').update(artifact).digest('hex'),
    workers:output.activation.workers, elapsedMs, scores, costs:receipt.costs, operations};
}

const before = await profile(baseline);
const after = await profile(candidate);
assert.notEqual(before.diagnosticSha256, after.diagnosticSha256);
assert.equal(before.workers, after.workers);
for (const field of ['gatheredBytes','sourceBytes','localBytes','acceptedBytes']) {
  assert.equal(before.costs[field], after.costs[field]);
}
const counts = x => Object.fromEntries(Object.entries(x.operations).map(([k,v]) => [k,v.count]));
assert.deepEqual(counts(before), counts(after));
console.log(JSON.stringify({weights:reference.weights, tokens, before, after}, null, 2));
