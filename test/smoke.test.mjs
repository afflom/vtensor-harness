import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { blake3Hex } from '../src/prism/runtime.mjs';
import { CreditAimdController } from '../src/protocol/credit-aimd.mjs';
import { RingArena } from '../src/host/ring-arena.mjs';
import { generateMoeDecodeTrace } from '../src/harness/trace-generator.mjs';
import { planCoalescedReads } from '../src/provider/coalesced-slab-reader.mjs';
import { generateVramPage, VRAM_WORKLOAD_CLASSES } from '../src/harness/vram-workloads.mjs';
import { runStreamingBenchmark } from '../src/harness/runner.mjs';
import { buildSyntheticGguf, packGgufToUorc, parseGgufHeader } from '../src/packer/gguf-uorc-packer.mjs';
import { readObjects } from '../node_modules/prism-code/src/uorc.mjs';
import { PROBE_STATUS } from '../src/protocol/constants.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('schemas parse as valid JSON Schema Draft 2020-12 documents', () => {
  for (const name of ['uor.tensor-catalog.v1.schema.json', 'uor.tensor-shard.v1.schema.json']) {
    const raw = fs.readFileSync(path.join(rootDir, 'schemas', name), 'utf8');
    const schema = JSON.parse(raw);
    assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
    assert.ok(schema.required.length > 0);
  }
});

test('CreditAimdController scales up on low-stall confirms and halves on backpressure', () => {
  const aimd = new CreditAimdController({ initialCredits: 4, maxCredits: 8 });
  aimd.onDispatch();
  assert.equal(aimd.inFlight, 1);
  aimd.onConfirm({ stallMs: 0.4 });
  assert.equal(aimd.window, 5);
  aimd.onDispatch();
  aimd.onBackpressure();
  assert.equal(aimd.window, 2);
});

test('RingArena prefetches, waits, caches L1 hits, and evicts LRU released slots', async () => {
  const arena = new RingArena({
    arenaBytes: 4 * 1024 * 1024,
    ringOffset: 1024 * 1024,
    ringSlots: 2,
    slotBytes: 1024 * 1024,
    useShared: false,
    tileLoader: async (_kappa, view) => {
      view.fill(0xab);
      return view.byteLength;
    },
  });

  const trace = generateMoeDecodeTrace({
    layers: 1,
    experts: 8,
    activeExperts: 2,
    tokens: 1,
    tileBytes: 64 * 1024,
  });
  assert.equal(trace.length, 3);

  const s0 = arena.ring_prefetch(trace[0].kappa, trace[0].byteLength);
  const w0 = await arena.ring_wait(s0);
  assert.equal(arena.bytes[w0.offset], 0xab);
  assert.equal(arena.kappa_probe(trace[0].kappa), PROBE_STATUS.L1_RING);
  arena.ring_release(s0);

  const s1 = arena.ring_prefetch(trace[1].kappa, trace[1].byteLength);
  await arena.ring_wait(s1);
  arena.ring_release(s1);

  const s2 = arena.ring_prefetch(trace[2].kappa, trace[2].byteLength);
  await arena.ring_wait(s2);
  arena.ring_release(s2);
  assert.equal(arena.metrics.evictions, 1);
});

test('planCoalescedReads merges adjacent/small-gap slab reads and splits across large gaps', () => {
  const batches = planCoalescedReads([
    { slabId: 'slab-0', offset: 0, byteLength: 4096, kappa: 'k1' },
    { slabId: 'slab-0', offset: 8192, byteLength: 4096, kappa: 'k2' },
    { slabId: 'slab-0', offset: 512 * 1024, byteLength: 4096, kappa: 'k3' },
  ], { maxGapBytes: 16384 });

  assert.equal(batches.length, 2);
  assert.equal(batches[0].items.length, 2);
  assert.equal(batches[0].gapBytes, 4096);
  assert.equal(batches[0].byteLength, 12288);
  assert.equal(batches[1].items.length, 1);
});

test('vRAM workload classes (S, F, M, U, R, D, W) generate deterministic 4 KiB pages', () => {
  for (const kind of Object.keys(VRAM_WORKLOAD_CLASSES)) {
    const p1 = generateVramPage(kind, 3);
    const p2 = generateVramPage(kind, 3);
    assert.equal(p1.byteLength, 4096);
    assert.deepEqual(p1, p2);
  }
});

test('GGUF-to-UORC v6 packer parses GGUF v3, emits BLAKE3-sealed UORC archives, and streams through RingArena', async () => {
  const q8Data = new Uint8Array((64 / 32) * 34 * 128);
  for (let i = 0; i < q8Data.byteLength; i += 1) q8Data[i] = (i * 19 + 7) & 0xff;

  const gguf = buildSyntheticGguf({
    tensors: [
      { name: 'blk.0.attn_qkv.weight', shape: [64, 128], ggmlTypeId: 8, data: q8Data },
      { name: 'blk.0.experts.0.up.weight', shape: [64, 128], ggmlTypeId: 8, data: q8Data },
    ],
  });

  const header = parseGgufHeader(gguf);
  assert.equal(header.tensors.length, 2);
  assert.equal(header.tensors[0].ggmlType, 'Q8_0');

  const packed = packGgufToUorc(gguf, { modelId: 'test-moe-q8', maxTileBytes: 64 * 1024 });
  assert.equal(packed.catalogManifest.schemaVersion, 'uor.tensor-catalog.v1');
  assert.equal(packed.shardManifest.schemaVersion, 'uor.tensor-shard.v1');
  assert.equal(packed.uorcBundles.length, 1);
  assert.match(packed.uorcBundles[0].label, /^blake3:[0-9a-f]{64}$/);

  const extracted = readObjects(packed.uorcBundles[0].archiveBytes);
  assert.equal(extracted.length, 2);

  // Stream the packed GGUF bundle end-to-end through RingArena + VTensorAdapter
  const receipt = await runStreamingBenchmark({
    tokens: 2,
    arenaBytes: 8 * 1024 * 1024,
    ringOffset: 1024 * 1024,
    ringSlots: 6,
    slotBytes: 256 * 1024,
    verifyPolicy: 'every_load',
    kvSpillPages: 2,
    forceMemory: true,
    blake3HexFn: blake3Hex,
    packedBundle: packed,
  });

  assert.equal(receipt.workload.steps, 4);
  assert.ok(receipt.kvSpill.writeBytes > 0);
  assert.ok(receipt.streaming.l2BatchRpcs >= 1);
});

test('runStreamingBenchmark coalesces Credit-AIMD prefetch waves and executes bidirectional KV spill', async () => {
  const receipt = await runStreamingBenchmark({
    layers: 3,
    experts: 8,
    activeExperts: 2,
    tokens: 2,
    tileBytes: 64 * 1024,
    arenaBytes: 8 * 1024 * 1024,
    ringOffset: 1024 * 1024,
    ringSlots: 8,
    slotBytes: 256 * 1024,
    verifyPolicy: 'every_load',
    kvSpillPages: 2,
    forceMemory: true,
    blake3HexFn: blake3Hex,
  });

  assert.equal(receipt.schemaVersion, 'uor.harness-receipt.v1');
  assert.equal(receipt.workload.steps, 18);
  assert.equal(receipt.streaming.streamedBytes, 18 * 64 * 1024);
  // Coalesced batch RPCs must be strictly fewer than individual L2 loads
  assert.ok(receipt.streaming.l2BatchRpcs < receipt.streaming.l2Hits);
  assert.equal(receipt.kvSpill.spilledBlocks, 6); // 3 layers * 2 tokens
  assert.ok(receipt.kvSpill.readBytes > 0);
});
