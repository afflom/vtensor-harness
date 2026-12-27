import {readFileSync} from 'node:fs';
import {product} from '../src/prism/qwen.mjs';
import {modelKappa} from '../src/prism/admission.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metrics } from '../tools/measure-fresh.mjs';

test('fresh measurement separates first text, decode steps, disk reads and browser materialization', () => {
  const probe = {
    firstMs: 200,
    totalMs: 1200,
    samples: [
      [1, 100],
      [3, 150],
      [7, 160],
    ].map(([cpuSeconds, diskBytes]) => ({ pids: ['a'], cpuSeconds, diskBytes })),
    timings: { cache_n: 0, prompt_n: 5, predicted_n: 3, predicted_ms: 1000 },
    first: { localBytes: 100, gatheredBytes: 120, localMicros: 50 },
    receipt: {
      usage: { cached: 0, generated: 3 },
      costs: { unconfirmed: 0, localBytes: 120, gatheredBytes: 160, localMicros: 58 },
    },
  };
  const sample = metrics(probe);
  assert.equal(sample.decodeTokensPerSecond, 2);
  assert.equal(sample.cpuSecondsPerDecode, 2);
  assert.equal(sample.diskBytesPerDecode, 5);
  assert.equal(sample.localBytesPerDecode, 10);
  assert.equal(sample.gatheredBytesPerDecode, 20);
  assert.equal(sample.localMicrosPerDecode, 4);
  assert.equal(sample.diskBytesToVisible, 50);
  assert.equal(sample.cpuSecondsToVisible, 2);
  for (const change of [{ cache_n: 1 }, { predicted_n: 1 }, { predicted_ms: 0 }]) {
    assert.throws(() => metrics({ ...probe, timings: { ...probe.timings, ...change } }));
  }
  assert.throws(() => metrics({ ...probe, firstMs: undefined }));
  assert.throws(
    () => metrics({ ...probe, samples: [...probe.samples.slice(0, 2), { pids: ['b'] }] }),
    /tree changed/,
  );
});

test('the basis comparison binds the same uncached task to its original releases', () => {
  const read = name => JSON.parse(readFileSync('prism/'+name+'.json'));
  const release = read('verification');
  const {previousRelease} = read('lease-comparison');
  assert.equal(release.modelKappa,modelKappa);
  assert.equal(release.wasmSha256,previousRelease.wasmSha256);
  const evidence = read('basis-comparison');
  const current = read('fresh-native');
  assert.equal(current.modelKappa,release.modelKappa);
  assert.equal(current.executableSha256,release.executableSha256);
  assert.deepEqual(current.request,evidence.request);
  assert.equal(current.weights,product.root);
  assert.equal(current.text,evidence.text);
  assert.equal(current.metrics.promptTokens,evidence.native.after.metrics.promptTokens);
  assert.ok(current.metrics.totalMs>current.metrics.firstMs && current.metrics.decodeTokensPerSecond>0);
  assert.equal(evidence.weights,product.root);
  assert.deepEqual(evidence.request,read('fresh-request'));
  assert.equal(evidence.request.cache_prompt,false);
  assert.ok(evidence.text.trim());
  for (const host of ['native','browser']) {
    const {before,after} = evidence[host];
    assert.equal(after.modelKappa,previousRelease.modelKappa);
    assert.equal(after.sha256,host === 'native' ? previousRelease.executableSha256 : previousRelease.wasmSha256);
    assert.notEqual(before.sha256,after.sha256);
    for (const sample of [before,after]) {
      assert.equal(sample.workers,release.providers[host].workers);
      const m = sample.metrics;
      assert.equal(m.promptTokens,evidence.native.before.metrics.promptTokens);
      assert.equal(m.outputTokens,evidence.native.before.metrics.outputTokens);
      assert.ok(m.firstMs > 0 && m.totalMs > m.firstMs && m.decodeTokensPerSecond > 0);
      assert.ok(m.cpuSecondsPerDecode > 0 && m.diskBytesPerDecode >= 0);
    }
  }
  const {before,after} = evidence.browser;
  assert.deepEqual(after.routed,before.routed);
  assert.equal(after.costs.gatheredBytes,before.costs.gatheredBytes);
  assert.equal(after.costs.residentBytes,before.costs.residentBytes);
  assert.ok(after.metrics.localBytesPerDecode < before.metrics.localBytesPerDecode);
  assert.ok(after.costs.localBytes < before.costs.localBytes);
  assert.equal(after.costs.unconfirmed,0);
  assert.equal(after.routed.expertBytesPerDecode,release.cold.localBytes);
  assert.equal(after.metrics.gatheredBytesPerDecode,release.cold.gatheredBytes);
});
