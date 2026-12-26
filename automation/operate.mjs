import { checkpointKappa, modelKappa } from '../src/prism/admission.mjs';
import { telemetry } from '../src/telemetry.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blake3Hex, canonicalJson } from '../src/prism/runtime.mjs';
import { runStreamingBenchmark } from '../src/harness/runner.mjs';
import { VRAM_WORKLOAD_CLASSES } from '../src/harness/vram-workloads.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(
  process.argv[2] || path.join(__dirname, '..', 'dist', 'sweep-receipt.json')
);
fs.mkdirSync(path.dirname(outPath), { recursive: true });

const wasmBytes = fs.readFileSync(new URL('../dist/harness.wasm', import.meta.url));
const policySweep = [];
for (const verifyPolicy of ['ingest_only', 'every_load']) {
  for (const ringSlots of [8, 24]) {
    const res = await runStreamingBenchmark({
      wasmBytes,
      layers: 6,
      experts: 32,
      activeExperts: 4,
      tokens: 3,
      tileBytes: 256 * 1024,
      arenaBytes: 64 * 1024 * 1024,
      ringOffset: 4 * 1024 * 1024,
      ringSlots,
      slotBytes: 1024 * 1024,
      verifyPolicy,
      vramPageClass: 'M',
      kvSpillPages: 4,
      forceMemory: true,
      blake3HexFn: blake3Hex,
    });
    policySweep.push({
      adapterMode: res.adapterMode,
      cost: res.cost,
      verifyPolicy,
      ringSlots,
      effectiveGBs: res.streaming.effectiveGBs,
      l1HitRate: res.streaming.l1HitRate,
      evictions: res.streaming.evictions,
      p95StallMs: res.streaming.p95StallMs,
      totalVerifyMs: res.streaming.totalVerifyMs,
      l2BatchRpcs: res.streaming.l2BatchRpcs,
      l2CoalescedExtents: res.streaming.l2CoalescedExtents,
      kvSpillWriteBytes: res.kvSpill.writeBytes,
    });
  }
}

const classSweep = [];
for (const kind of Object.keys(VRAM_WORKLOAD_CLASSES)) {
  const res = await runStreamingBenchmark({
    wasmBytes,
    layers: 4,
    experts: 16,
    activeExperts: 4,
    tokens: 2,
    tileBytes: 128 * 1024,
    arenaBytes: 32 * 1024 * 1024,
    ringOffset: 4 * 1024 * 1024,
    ringSlots: 12,
    slotBytes: 512 * 1024,
    verifyPolicy: 'ingest_only',
    vramPageClass: kind,
    kvSpillPages: 2,
    forceMemory: true,
    blake3HexFn: blake3Hex,
  });
  classSweep.push({
    adapterMode: res.adapterMode,
    cost: res.cost,
    vramClass: kind,
    description: VRAM_WORKLOAD_CLASSES[kind],
    effectiveGBs: res.streaming.effectiveGBs,
    l1HitRate: res.streaming.l1HitRate,
    rollingChecksum: res.streaming.rollingChecksum,
  });
}

const reportBody = {
  schemaVersion: 'uor.harness-sweep.v1',
  modelKappa, checkpointKappa,
  bridgeKappa: `blake3:${blake3Hex(wasmBytes)}`,
  host: {
    cpu: os.cpus()[0]?.model || 'unknown',
    arch: os.arch(),
    kernel: os.release(),
    node: process.version,
  },
  policySweep,
  classSweep,
};

const receiptKappa = `blake3:${blake3Hex(new TextEncoder().encode(canonicalJson(reportBody)))}`;
const fullReport = { receiptKappa, ...reportBody };

fs.writeFileSync(outPath, JSON.stringify(fullReport, null, 2) + '\n');
console.log(JSON.stringify(fullReport, null, 2));
await telemetry().shutdown();
