import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { address, bindGuest, debit, operation, modelKappa } from '../src/prism/admission.mjs';
import { frame, receive } from '../src/prism/transport.mjs';
import { createWeightReader } from '../src/host/weight-reader.mjs';
import { RingArena } from '../src/host/ring-arena.mjs';
import { UorBrowserProvider } from '../src/provider/uor-browser-provider.mjs';
import { runStreamingBenchmark } from '../src/harness/runner.mjs';
import { createTelemetry } from '../src/telemetry.mjs';
import { kappa } from '../src/prism/runtime.mjs';
import { parseConfig } from '../pages/startup.mjs';
import model from '../prism/harness-model.json' with { type: 'json' };
import emission from '../prism/emission.json' with { type: 'json' };

const wasm = readFileSync('dist/harness.wasm');
const geometry = { ringSlots: 2, slotBytes: 256, ringOffset: 2 ** 21 };

test('Prism MCP graph and executable match their receipt and replay both decisions', () => {
  assert.equal(Object.keys(model.facets).length, 12);
  assert.equal(emission.wasm.emissionReceipt.sourceModelKappa, modelKappa);
  const guest = bindGuest(model, emission);
  assert.equal(guest.facet_bitmask(), 4095);
  assert.deepEqual(emission.runs.filter(r => r.executionResult.x >= 0).map(r => r.executionResult.kappaEval), [7, -1]);
  const wrong = structuredClone(model);
  wrong.facets.desiredState.storage.ring.ringSlots++;
  assert.throws(() => bindGuest(wrong, emission), /identity/);
  const mismatch = structuredClone(emission);
  mismatch.wasm.wasmBase64 = 'AA==';
  assert.throws(() => bindGuest(model, mismatch), /identity/);
  const replay = structuredClone(emission);
  replay.runs[0].executionResult.kappaEval++;
  assert.throws(() => bindGuest(model, replay), /diverged/);
});

test('the emitted UML guest and charge program gate order, bounds and exhaustion', () => {
  const next = operation();
  assert.throws(() => next('compute'), /transition/);
  assert.deepEqual(['admit','transfer','compute','release'].map(next), [1,2,3,0]);
  for (const dimension of Object.keys(model.facets.desiredState.cost.dimensions)) {
    assert.equal(debit(dimension, 15, 15), 0);
    assert.equal(debit(dimension, 20, 13), 7);
    assert.throws(() => debit(dimension, 12, 13), /exceeded/);
    for (const credit of [2 ** 30, 2 ** 31, 18543226176, Number.MAX_SAFE_INTEGER]) {
      for (const request of [0,1,2**30-1,credit-1,credit]) {
        assert.equal(debit(dimension,credit,request),credit-request);
      }
      assert.throws(() => debit(dimension,credit-1,credit), /exceeded/);
    }
    for (const n of [-1, 0.1, 2 ** 53, NaN]) assert.throws(() => debit(dimension, n, 1), /Invalid/);
  }
});

test('κ deduplicates content across offsets and files, preserving the view', async () => {
  const reader = await createWeightReader(wasm, geometry);
  const bytes = new Uint8Array(512).fill(41);
  const a = await reader.send(new Blob([bytes]), 256, 256, 'a');
  const b = await reader.send(new Blob([bytes]), 0, 256, 'b');
  assert.equal(a.payload, b.payload);
  assert.notEqual(a.view, b.view);
  assert.equal(reader.stats().reads, 1);
  assert.equal(reader.stats().uniqueBytes, 256);
  assert.equal(reader.stats().duplicateTiles, 1);
  assert.equal(reader.stats().reusedAddressBytes, 512);
  for (const [offset, length] of [[1, 128], [0, 512], [300, 256], [512, 0]]) {
    const msg = await reader.send(new Blob([bytes]), offset, length, 'partial');
    assert.deepEqual(receive(msg, 'partial', offset, length), bytes.slice(offset, offset + length));
  }
  assert.equal(reader.stats().reusedAddressBytes, 512);
  assert.deepEqual(receive(a, 'a', 256, 256), bytes.slice(256));
  assert.throws(() => receive(a, 'b', 0, 256), /mismatch/);
  new Uint8Array(a.buffer)[1]++;
  assert.throws(() => receive(a, 'a', 256, 256), /mismatch/);
  assert.throws(() => receive(frame(b.buffer, 'b', 0, 1), 'b', 0, 1), /Invalid/);
});

test('a queued prefetch stays reserved even after the first duplicate releases it', async () => {
  const ring = new RingArena({ ...geometry, arenaBytes: 2 ** 22 });
  const id = ring.ring_prefetch('first', 8);
  assert.equal(ring.ring_prefetch('first', 8), id);
  await ring.ring_wait(id);
  ring.ring_release(id);
  ring.ring_prefetch('second', 8);
  assert.throws(() => ring.ring_prefetch('third', 8), /exhausted/);
  await ring.ring_wait(id);
  ring.ring_release(id);
  assert.equal(ring.ring_prefetch('third', 8), id);
});

test('content is checked again when an evicted placement is resolved', async () => {
  const reader = await createWeightReader(wasm, { ...geometry, ringSlots: 1 });
  let byte = 3;
  const source = { size: 8, slice() { return new Blob([new Uint8Array(8).fill(byte)]); } };
  await reader.read(source, 0, 8);
  await reader.read(new Blob([new Uint8Array(geometry.slotBytes)]), 0, 8);
  assert.equal(reader.stats().reads, 2);
  byte++;
  await assert.rejects(reader.read(source, 0, 8), /backing changed/);
});

test('deployment budgets reject excess before reading or generating and release on abort', async t => {
  const budgets = { storageBytes: 512, transportBytes: 8, outputTokens: 12 };
  assert.deepEqual(parseConfig({ budgets }, 'https://example.org/').budgets, budgets);
  assert.throws(() => parseConfig({ budgets: { outputTokens: 2 ** 31 } }, 'https://example.org/'));
  await assert.rejects(createWeightReader(wasm, geometry, { storageBytes: 511 }), /storageBytes/);
  const bad = await createWeightReader(wasm, geometry, budgets);
  await assert.rejects(bad.read(new Blob(['123456789']), 0, 9), /transportBytes/);
  assert.equal(bad.stats().sourceBytes, 0);
  await assert.rejects(bad.read(new Blob(['1']),0,1), /closed/);
  assert.throws(() => bad.grant({},512), /closed/);
  const reader = await createWeightReader(wasm, geometry, budgets, null, address('fixture'));
  await reader.read(new Blob(['12345']), 0, 5);
  assert.throws(() => reader.grant({ max_tokens: 13 }, 512), /computeUnits/);
  const request = { messages: [{ role: 'user', content: 'private prompt' }] };
  const telemetry = createTelemetry();
  t.after(() => telemetry.shutdown());
  const op = telemetry.begin('gen_ai.chat');
  const grant = reader.grant(request, 512);
  const execution = grant.observe(op);
  assert.equal(grant.units, 12);
  assert.throws(() => reader.grant(request, 512), /already running/);
  execution.end('cancelled');
  const again = reader.grant(request, 512);
  again.finish('cancelled');
  const report = await telemetry.snapshot();
  assert.equal(report.spans[0].attributes['vtensor.compute.admitted_tokens'], 12);
  assert.doesNotMatch(JSON.stringify(report), /private prompt|blake3:/);
});

test('idempotent puts and deterministic vTensor work use separately measured units', async () => {
  const provider = new UorBrowserProvider({ forceMemory: true });
  const bytes = Uint8Array.of(1, 2, 3);
  await provider.ingestTile(kappa(bytes), bytes);
  await provider.ingestTile(kappa(bytes), bytes);
  assert.equal(provider.storedBytes, 3);
  assert.equal(provider.reusedBytes, 3);
  const options = { layers: 1, experts: 1, activeExperts: 1, tokens: 3, tileBytes: 256,
    ...geometry, arenaBytes: 2 ** 22, kvSpillPages: 0, forceMemory: true, wasmBytes: wasm };
  const receipt = await runStreamingBenchmark(options);
  assert.equal(receipt.modelKappa, modelKappa);
  assert.ok(receipt.cost.reusedProjections >= 4);
  assert.equal(receipt.cost.projectionWork, 4 * receipt.workload.uniqueTiles);
  assert.equal(receipt.cost.executedBytes, 256 * receipt.workload.uniqueTiles);
  await assert.rejects(runStreamingBenchmark({ ...options, maxProjectionWork: 1 }), /computeUnits/);
});

test('Prism flow proof caps credits and rejects any changed dependency or limit', async () => {
  const { bindFlow, policy } = await import('../src/prism/admission.mjs');
  const { CreditAimdController } = await import('../src/protocol/credit-aimd.mjs');
  const aimd = new CreditAimdController({ initialCredits: 50, maxCredits: 64 });
  assert.equal(aimd.window, policy.credits);
  for (let i = 0; i < 32; i++) { aimd.onDispatch(); aimd.onConfirm(); }
  assert.equal(aimd.window, policy.maxCredits);
  const fixture = JSON.parse(readFileSync('prism/flow.json'));
  fixture.checkpoint.steps[2].requires = [];
  assert.throws(() => bindFlow(fixture), /checkpoint/);
});

test('multiple κ extents share one slot without losing reservation or eviction safety', async () => {
  const ring = new RingArena({ arenaBytes: 8, ringOffset: 0, ringSlots: 1, slotBytes: 8,
    packTiles: true, tileLoader: (key, view) => { view.fill(key.charCodeAt(0)); } });
  const pin = async key => ring.ring_wait(ring.ring_prefetch(key, 4), key);
  const a = await pin('a');
  assert.throws(() => ring.ring_prefetch('b', 4), /exhausted/);
  ring.ring_release(a.slotId);
  const b = await pin('b');
  assert.equal(a.slotId, b.slotId);
  assert.equal(b.offset, 4);
  assert.equal(ring.metrics.packedTiles, 1);
  assert.deepEqual([...ring.bytes], [97,97,97,97,98,98,98,98]);
  assert.throws(() => ring.ring_prefetch('a', 5), /length/);
  const reserved = ring.ring_prefetch('a', 4);
  ring.ring_release(b.slotId);
  assert.throws(() => ring.ring_prefetch('c', 4), /exhausted/);
  assert.equal((await ring.ring_wait(reserved, 'a')).offset, 0);
  ring.ring_release(reserved);
  const c = await pin('c');
  assert.deepEqual([...ring.kappaToSlot.keys()], ['c']);
  assert.equal(c.offset, 0);
  await assert.rejects(ring.ring_wait(c.slotId, 'b'), /Unbound/);
  ring.ring_release(c.slotId);
});
