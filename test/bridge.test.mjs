import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RingArena } from '../src/host/ring-arena.mjs';
import { VTensorAdapter } from '../src/host/vtensor-adapter.mjs';
import { createWeightReader } from '../src/host/weight-reader.mjs';
import { runStreamingBenchmark } from '../src/harness/runner.mjs';
import { createTelemetry } from '../src/telemetry.mjs';

const wasm = readFileSync('dist/harness.wasm');
const ring = { ringSlots: 2, ringOffset: 2 ** 21, slotBytes: 256 };

test('the actual vTensor module projects the same pinned bytes the provider wrote', async () => {
  const arena = new RingArena({ ...ring, arenaBytes: 2 ** 22, useWasm: true,
    tileLoader: (_key, view) => { view.set([70, 2, 7, 11]); } });
  const adapter = new VTensorAdapter({ arena });
  await adapter.loadWasm(wasm);
  const kernels = adapter.wasmInstance.exports;
  const id = arena.ring_prefetch('fixture', 4);
  const slot = await arena.ring_wait(id);
  assert.equal(adapter.executeOnSlot(slot).checksum, 64);
  arena.slotView(id, 0, 1)[0] = 1;
  assert.equal(adapter.executeOnSlot(slot).checksum, -5);
  assert.equal(kernels.vtensor_work_units(), 2n);
  assert.equal(kernels.vtensor_slot_address(ring.ringOffset, 256, 2, 1, 255, 2), 0);
  assert.equal(kernels.vtensor_slot_address(1, 256, 2, 0, 0, 1), 0);
  assert.equal(kernels.vtensor_slot_address(arena.arenaBytes, 256, 1, 0, 0, 1), 0);
  assert.throws(() => arena.slotView(id, 3, 2), /Outside/);
  arena.ring_release(id);
  assert.throws(() => adapter.executeOnSlot(slot), /pinned/);
  await assert.rejects(adapter.loadWasm(Uint8Array.of(0,97,115,109,1,0,0,0)), /bridge identity/);
});

test('weight requests span waves, preserve EOF and separate blobs, with OTel measurements', async t => {
  const reader = await createWeightReader(wasm, ring);
  const bytes = Uint8Array.from({ length: 2051 }, (_, i) => i % 251);
  const blob = new Blob([bytes]);
  const other = new Blob([new Uint8Array(300).fill(9)]);
  const otel = createTelemetry();
  t.after(() => otel.shutdown());
  await otel.run('inference.initialize', async op => {
    const reads = await Promise.all([reader.read(blob, 131, 2200), reader.read(blob, 2048, 5),
      reader.read(other, 255, 3), reader.read(blob, blob.size, 20)]);
    assert.deepEqual(new Uint8Array(reads[0]), bytes.slice(131));
    assert.deepEqual(new Uint8Array(reads[1]), bytes.slice(2048));
    assert.deepEqual([...new Uint8Array(reads[2])], [9, 9, 9]);
    assert.equal(reads[3].byteLength, 0);
    op.ring(reader.stats());
  });
  assert.equal(reader.stats().inFlight, 0);
  const { spans } = await otel.snapshot();
  assert.equal(spans[0].attributes['vtensor.bytes'], 1926);
  assert.equal(spans[0].attributes['vtensor.ring.hits'], 1);
  assert.equal(spans[0].attributes['vtensor.ring.reads'], 11);
});

test('invalid regions and truncated reads fail closed', async () => {
  await assert.rejects(createWeightReader(wasm, { ...ring, ringOffset: 16, slotBytes: 2 ** 20 }), /rejected/);
  const reader = await createWeightReader(wasm, ring);
  await assert.rejects(reader.read({ size: 500, slice() { return new Blob(); } }, 5, 300), /Incomplete/);
  assert.equal(reader.stats().inFlight, 0);
  assert.equal(reader.stats().delivered, 0);
});

test('the benchmark requires the bridge and matches the reference vRAM trace', async () => {
  const options = { layers: 2, tokens: 2, experts: 4, activeExperts: 2, tileBytes: 4096,
    slotBytes: 4096, ringSlots: 6, ringOffset: 2 ** 21, arenaBytes: 2 ** 22, forceMemory: true };
  await assert.rejects(runStreamingBenchmark(options), /bridge is required/);
  const actual = await runStreamingBenchmark({ ...options, wasmBytes: wasm });
  assert.equal(actual.adapterMode, 'vtensor-wasm');
  assert.ok(actual.projectionWork > 0);
  assert.equal(actual.streaming.rollingChecksum, -965);
  assert.ok(actual.kvSpill.readBytes > 0);
});

test('the in-memory provider rejects corrupted tiles before recording them as verified', async () => {
  const { UorBrowserProvider } = await import('../src/provider/uor-browser-provider.mjs');
  const provider = new UorBrowserProvider({ forceMemory: true });
  await assert.rejects(provider.ingestTile('blake3:bad', Uint8Array.of(1)), /mismatch/);
  assert.equal(await provider.probe('blake3:bad'), false);
});

test('the Prism manifest selects the same facets and kernel lock as the host', async () => {
  const { parseManifest } = await import('../node_modules/prism-code/src/manifest.mjs');
  const protocol = await import('../src/protocol/constants.mjs');
  for (const target of ['browser', 'node']) {
    const { manifest } = parseManifest(readFileSync('prism.toml', 'utf8'), { target });
    const { desiredState: facets } = JSON.parse(readFileSync(manifest.model.source, 'utf8')).facets;
    assert.equal(facets.identity.abiVersion, protocol.ABI_VERSION);
    assert.equal(facets.flowControl.initialCredits, protocol.DEFAULT_AIMD.initialCredits);
    assert.deepEqual(facets.storage.coalescing, protocol.DEFAULT_COALESCING);
    const sources = readFileSync(facets.runtime.kernelLock, 'utf8');
    const bindings = facets.execution;
    for (const kernel of [bindings.readWindow, bindings.weightAddress, ...bindings.occupancy]) {
      assert.ok(sources.includes('/' + kernel + '/src/lib.rs'));
    }
    const exports = WebAssembly.Module.exports(new WebAssembly.Module(wasm));
    assert.ok(exports.some(entry => entry.name === bindings.benchmark));
  }
});

test('an unavailable worker or compute kernel cannot select another backend', async () => {
  const { UorBrowserProvider } = await import('../src/provider/uor-browser-provider.mjs');
  await assert.rejects(new UorBrowserProvider().init(), /OPFS/);
  assert.throws(() => new VTensorAdapter({ arena: {} }).executeOnSlot({}), /Unbound/);
});
