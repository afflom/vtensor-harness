import {readFileSync} from 'node:fs';
import {product} from '../src/prism/qwen.mjs';
import {modelKappa} from '../src/prism/admission.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metrics } from '../tools/measure-fresh.mjs';

// Compare archived requests under the API alias of their original release.
function archivedRequest(fixture) {
  assert.equal(fixture.model, product.id);
  const {application}=JSON.parse(readFileSync('prism/schedule-identity.json'));
  return {...fixture,model:new URL(application).pathname.split('/').at(-1)};
}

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
  assert.equal(read('release-0.7.18').wasmSha256,previousRelease.wasmSha256);
  assert.notEqual(release.wasmSha256,previousRelease.wasmSha256);
  const evidence = read('basis-comparison');
  const current = read('fresh-native');
  const projection=read('projection-comparison');
  assert.equal(current.modelKappa,projection.previousModel);
  assert.equal(current.executableSha256,projection.previousExecutable);
  assert.deepEqual(current.request,evidence.request);
  assert.equal(current.weights,product.root);
  assert.equal(current.text,evidence.text);
  assert.equal(current.metrics.promptTokens,evidence.native.after.metrics.promptTokens);
  assert.ok(current.metrics.totalMs>current.metrics.firstMs && current.metrics.decodeTokensPerSecond>0);
  assert.equal(evidence.weights,product.root);
  assert.deepEqual(evidence.request,archivedRequest(read('fresh-request')));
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

test('the streamed projection trials compare the same uncached request and answer through worker revisions', () => {
  const read = name => JSON.parse(readFileSync('prism/' + name + '.json'));
  const trace = read('fresh-projection');
  const release = read('contraction-comparison');
  const baseline = read('fresh-native');
  const { unicast, ...published } = trace.releases;
  assert.match(unicast.sha256, /^[0-9a-f]{64}$/);
  assert.notEqual(unicast.sha256, release.previousExecutable);
  assert.deepEqual(published, {
    previous: { modelKappa: baseline.modelKappa, sha256: baseline.executableSha256 },
    current: { modelKappa: release.previousModel, sha256: release.previousExecutable },
  });
  assert.equal(trace.weights, product.root);
  assert.deepEqual(trace.request, archivedRequest(read('fresh-request')));
  assert.equal(trace.request.cache_prompt, false);
  assert.equal(trace.text, baseline.text);
  assert.deepEqual(trace.samples.map(sample => sample.release), ['unicast', 'previous', 'unicast', 'current', 'previous']);
  for (const sample of trace.samples) {
    assert.equal(sample.promptTokens, baseline.metrics.promptTokens);
    assert.equal(sample.outputTokens, baseline.metrics.outputTokens);
    assert.ok(sample.firstMs > 0 && sample.totalMs > sample.firstMs);
    assert.ok(sample.decodeTokensPerSecond > 0);
    assert.ok(sample.diskBytesToVisible >= 0 && sample.diskBytesPerDecode >= 0);
    assert.ok(sample.cpuSecondsToVisible > 0 && sample.cpuSecondsPerDecode > 0);
  }
});

for (const [name, prompt, basisName, next] of [
  ['fresh-contraction','fresh-lambda','contraction-comparison','dense-comparison'],
  ['fresh-dense','fresh-double','dense-comparison','chat-execution']
]) test(name + ' binds both packages and all returned top-five positions', () => {
  const read = name => JSON.parse(readFileSync('prism/' + name + '.json'));
  const trace = read(name);
  const basis = read(basisName);
  const {previous, current, request} = trace;
  assert.equal(trace.weights, product.root);
  assert.deepEqual(request, archivedRequest(read(prompt)));
  assert.equal(request.cache_prompt, false);
  assert.ok(request.logprobs && request.stream && trace.text.trim());
  assert.equal(previous.modelKappa, basis.previousModel);
  assert.equal(previous.executableSha256, basis.previousExecutable);
  assert.equal(current.modelKappa, read(next).previousModel);
  assert.equal(current.executableSha256, read(next).previousExecutable);
  assert.match(current.streamedScoresSha256, /^[0-9a-f]{64}$/);
  assert.equal(previous.streamedScoresSha256, current.streamedScoresSha256);
  assert.equal(previous.metrics.promptTokens, current.metrics.promptTokens);
  assert.equal(previous.metrics.outputTokens, current.metrics.outputTokens);
  assert.equal(trace.scores.length, trace.positions);
  assert.ok(trace.positions > 0 && trace.positions <= current.metrics.outputTokens);
  for (const [id, score, candidates] of trace.scores) {
    assert.equal(candidates.length, request.top_logprobs);
    assert.ok(candidates.some(([token, value]) => id === token && score === value));
  }
  const samples = [previous, current];
  if (name === 'fresh-dense') {
    assert.deepEqual(trace.order, ['current', 'previous']);
    assert.deepEqual(trace.reverse.order, ['previous', 'current']);
    for (const side of trace.reverse.order) {
      const repeat = trace.reverse[side];
      assert.equal(repeat.executableSha256, trace[side].executableSha256);
      assert.equal(repeat.streamedScoresSha256, trace[side].streamedScoresSha256);
      assert.equal(repeat.metrics.promptTokens, current.metrics.promptTokens);
      assert.equal(repeat.metrics.outputTokens, current.metrics.outputTokens);
      samples.push(repeat);
    }
  }
  for (const {metrics:m} of samples) {
    assert.ok(m.totalMs > m.firstMs && m.firstMs > 0 && m.decodeTokensPerSecond > 0);
    assert.ok(m.diskBytesToVisible >= 0 && m.diskBytesPerDecode >= 0);
    assert.ok(m.cpuSecondsToVisible > 0 && m.cpuSecondsPerDecode > 0);
  }
});
