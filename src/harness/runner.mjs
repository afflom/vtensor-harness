import { telemetry } from '../telemetry.mjs';
import { DEFAULT_AIMD } from '../protocol/constants.mjs';
import { RingArena } from '../host/ring-arena.mjs';
import { VTensorAdapter } from '../host/vtensor-adapter.mjs';
import { CreditAimdController } from '../protocol/credit-aimd.mjs';
import { UorBrowserProvider } from '../provider/uor-browser-provider.mjs';
import { generateMoeDecodeTrace } from './trace-generator.mjs';
import { generateVramPage } from './vram-workloads.mjs';

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

/**
 * End-to-end streaming benchmark runner for uor.tensor-streaming.v1.
 *
 * Key upgrades:
 * - Coalesced multi-tile batch prefetching (`readBatchIntoArena` receives an entire
 *   Credit-AIMD lookahead batch in one Worker RPC + coalesced OPFS slab read).
 * - Bidirectional KV-cache / `SavedState` write-back & read-back lane (`kvSpillPages`).
 * - Supports both synthetic 30B-A3B MoE traces and packed GGUF/UORC manifests (`packedBundle`).
 */
export async function runStreamingBenchmark(options) {
  return telemetry().run('harness.stream', async op => {
    const receipt = await runBenchmark(options, op);
    op.bytes(receipt.streaming.streamedBytes);
    return receipt;
  });
}

async function runBenchmark(options, parent) {
  if (options?.ringSlots < 2) throw new RangeError('Streaming requires at least two ring slots');
  const provider = new UorBrowserProvider({ forceMemory: options?.forceMemory });
  try {
    const info = await telemetry().run('provider.init', () => provider.init(), parent);
    return await stream(options, parent, provider, info);
  } finally {
    await telemetry().run('provider.close', () => provider.close(), parent);
  }
}

async function stream({
  layers = 8,
  experts = 32,
  activeExperts = 4,
  tokens = 2,
  tileBytes = 256 * 1024,
  arenaBytes = 32 * 1024 * 1024,
  ringOffset = 4 * 1024 * 1024,
  ringSlots = 16,
  slotBytes = 1024 * 1024,
  verifyPolicy = 'ingest_only', // 'ingest_only' | 'every_load'
  vramPageClass = 'M',
  kvSpillPages = 4,             // 4 KiB SavedState/KV pages spilled & restored per layer
  simulatedComputeMs = 0,
  forceMemory = false,
  blake3HexFn = null,
  wasmBytes = null,
  packedBundle = null,
  onProgress = null,
} = {}, parent, provider, providerInfo) {

  let trace = [];
  let ingestedBytes = 0;
  let uniqueTileCount = 0;
  const tIngest0 = performance.now();

  if (packedBundle) {
    // Stream real packed GGUF tiles
    uniqueTileCount = packedBundle.rawTiles.length;
    for (const tile of packedBundle.rawTiles) {
      await provider.ingestTile(tile.kappa, tile.bytes, { verify: Boolean(blake3HexFn) });
      ingestedBytes += tile.bytes.byteLength;
    }
    for (let tok = 0; tok < tokens; tok += 1) {
      for (const meta of packedBundle.shardManifest.tiles) {
        trace.push({
          token: tok,
          layer: meta.layer,
          expert: meta.expert,
          role: meta.role,
          kappa: meta.kappa,
          byteLength: meta.byteLength,
        });
      }
    }
  } else {
    // Build synthetic 30B-A3B MoE sparse decode trace
    trace = generateMoeDecodeTrace({
      layers,
      experts,
      activeExperts,
      tokens,
      tileBytes,
    });

    const uniqueKappas = new Map();
    for (const step of trace) {
      if (!uniqueKappas.has(step.kappa)) uniqueKappas.set(step.kappa, step);
    }
    uniqueTileCount = uniqueKappas.size;

    let tileIdx = 0;
    for (const [kappa, step] of uniqueKappas.entries()) {
      const tile = new Uint8Array(step.byteLength);
      const page = generateVramPage(vramPageClass, tileIdx++);
      for (let off = 0; off < tile.byteLength; off += page.byteLength) {
        const len = Math.min(page.byteLength, tile.byteLength - off);
        tile.set(page.subarray(0, len), off);
      }
      const actualKappa = blake3HexFn ? `blake3:${blake3HexFn(tile)}` : kappa;
      step.actualKappa = actualKappa;
      await provider.ingestTile(actualKappa, tile, { verify: Boolean(blake3HexFn) });
      ingestedBytes += tile.byteLength;
    }

    const kappaRemap = new Map();
    for (const [orig, step] of uniqueKappas.entries()) {
      kappaRemap.set(orig, step.actualKappa);
    }
    for (const step of trace) {
      step.kappa = kappaRemap.get(step.kappa);
    }
  }

  await telemetry().run('provider.flush', async op => {
    await provider.flush();
    op.bytes(ingestedBytes);
  }, parent);
  const ingestMs = performance.now() - tIngest0;

  // Wire RingArena with deferred micro-batch loader so multiple Credit-AIMD dispatches
  // coalesce into a single extent-bounded OPFS batch read!
  let totalVerifyMs = 0;
  let totalBatches = 0;
  let totalBatchRpcs = 0;
  let totalL2ReadBytes = 0;
  let pendingLoads = [];
  let flushScheduled = false;

  const flushPendingBatch = () => {
    flushScheduled = false;
    if (!pendingLoads.length) return;
    const wave = pendingLoads;
    pendingLoads = [];
    totalBatchRpcs += 1;

    provider
      .readBatchIntoArena(
        wave.map((w) => ({ kappa: w.kappa, targetOffset: w.slot.offset })),
        arena.buffer,
        { verifyEveryLoad: verifyPolicy === 'every_load', blake3HexFn }
      )
      .then((res) => {
        totalVerifyMs += res.totalVerifyMs;
        totalBatches += res.batchCount;
        totalL2ReadBytes += res.totalReadBytes;
        for (const w of wave) w.resolve(w.slot.byteLength);
      })
      .catch((err) => {
        for (const w of wave) w.reject(err);
      });
  };

  const arena = new RingArena({
    arenaBytes,
    ringOffset,
    ringSlots,
    slotBytes,
    useWasm: Boolean(wasmBytes),
    useShared: !forceMemory && typeof SharedArrayBuffer !== 'undefined',
    tileLoader: (kappa, _view, slot) =>
      new Promise((resolve, reject) => {
        pendingLoads.push({ kappa, slot, resolve, reject });
        if (!flushScheduled) {
          flushScheduled = true;
          queueMicrotask(flushPendingBatch);
        }
      }),
  });

  const maxCredits = Math.max(1, Math.min(DEFAULT_AIMD.maxCredits, ringSlots - 1));
  const aimd = new CreditAimdController({
    initialCredits: Math.min(DEFAULT_AIMD.initialCredits, maxCredits),
    maxCredits,
  });
  const adapter = new VTensorAdapter({ arena, simulatedComputeMs });
  if (wasmBytes) {
    await telemetry().run('vtensor.bind', () => adapter.loadWasm(wasmBytes), parent);
  }

  // Bidirectional KV-cache / SavedState write-back tracking
  let kvSpillWriteBytes = 0;
  let kvSpillReadBytes = 0;
  let kvSpillMs = 0;
  const spilledKvKappas = [];
  // The compiler reserves the low pages of an imported WASM memory.
  const scratchOffset = adapter.wasmInstance?.exports.__heap_base.value ?? 0;
  if (scratchOffset + kvSpillPages * 4096 > ringOffset) throw new RangeError('KV spill exceeds scratch region');

  const tRun0 = performance.now();
  const inFlightQueue = [];
  let nextDispatch = 0;
  let totalComputeMs = 0;
  let rollingChecksum = 0;
  let lastSpilledLayer = -1;

  for (let i = 0; i < trace.length; i += 1) {
    while (nextDispatch < trace.length && aimd.canDispatch() && inFlightQueue.length < ringSlots - 1) {
      const req = trace[nextDispatch++];
      aimd.onDispatch();
      const slotId = arena.ring_prefetch(req.kappa, req.byteLength);
      inFlightQueue.push({ req, slotId });
    }

    const current = inFlightQueue.shift();
    const waitInfo = await arena.ring_wait(current.slotId);

    if (waitInfo.stallMs > aimd.stallThresholdMs) {
      aimd.onBackpressure();
    } else {
      aimd.onConfirm({ stallMs: waitInfo.stallMs });
    }

    try {
      const exec = adapter.executeOnSlot(waitInfo);
      totalComputeMs += exec.computeMs;
      rollingChecksum = (rollingChecksum ^ exec.checksum) | 0;
    } finally {
      arena.ring_release(current.slotId);
    }

    // Bidirectional KV-cache / SavedState spill once per layer boundary
    const stepKey = `${current.req.token}:${current.req.layer}`;
    if (kvSpillPages > 0 && stepKey !== lastSpilledLayer) {
      lastSpilledLayer = stepKey;
      const tKv0 = performance.now();
      const kvBlock = new Uint8Array(kvSpillPages * 4096);
      for (let p = 0; p < kvSpillPages; p += 1) {
        kvBlock.set(generateVramPage(vramPageClass, i + p), p * 4096);
      }
      const kvKappa = blake3HexFn
        ? `blake3:${blake3HexFn(kvBlock)}`
        : `blake3:${String(i).padStart(64, '0')}`;
      await provider.ingestTile(kvKappa, kvBlock, { verify: Boolean(blake3HexFn) });
      kvSpillWriteBytes += kvBlock.byteLength;
      spilledKvKappas.push({ kappa: kvKappa, byteLength: kvBlock.byteLength });

      // Restore previous layer's spilled KV block into scratch region
      if (spilledKvKappas.length > 1) {
        const prevKv = spilledKvKappas[spilledKvKappas.length - 2];
        await provider.readBatchIntoArena(
          [{ kappa: prevKv.kappa, targetOffset: scratchOffset }],
          arena.buffer,
          { verifyEveryLoad: false }
        );
        kvSpillReadBytes += prevKv.byteLength;
      }
      kvSpillMs += performance.now() - tKv0;
    }

    if (onProgress && (i % 16 === 0 || i === trace.length - 1)) {
      onProgress({ step: i + 1, total: trace.length, window: aimd.window });
    }
  }

  const runMs = performance.now() - tRun0;

  const sortedWaits = [...arena.metrics.waitSamplesMs].sort((a, b) => a - b);
  const streamedBytes = adapter.weightsProcessedBytes;
  const effectiveGBs = runMs > 0 ? (streamedBytes / 1e9) / (runMs / 1000) : 0;
  const l1HitRate = trace.length > 0 ? arena.metrics.l1Hits / trace.length : 0;

  return {
    schemaVersion: 'uor.harness-receipt.v1',
    providerMode: providerInfo.mode,
    adapterMode: adapter.mode,
    projectionWork: Number(adapter.wasmInstance?.exports.vtensor_work_units() ?? 0),
    verifyPolicy,
    workload: {
      layers,
      experts,
      activeExperts,
      tokens,
      tileBytes,
      steps: trace.length,
      uniqueTiles: uniqueTileCount,
      vramPageClass,
    },
    ingest: {
      ingestedBytes,
      ingestMs: Number(ingestMs.toFixed(2)),
    },
    streaming: {
      streamedBytes,
      runMs: Number(runMs.toFixed(2)),
      effectiveGBs: Number(effectiveGBs.toFixed(3)),
      l1Hits: arena.metrics.l1Hits,
      l2Hits: arena.metrics.l2Hits,
      l1HitRate: Number((l1HitRate * 100).toFixed(1)),
      evictions: arena.metrics.evictions,
      p50StallMs: Number(percentile(sortedWaits, 50).toFixed(3)),
      p95StallMs: Number(percentile(sortedWaits, 95).toFixed(3)),
      totalComputeMs: Number(totalComputeMs.toFixed(2)),
      totalVerifyMs: Number(totalVerifyMs.toFixed(2)),
      l2BatchRpcs: totalBatchRpcs,
      l2CoalescedExtents: totalBatches,
      l2ReadBytes: totalL2ReadBytes,
      finalAimdWindow: aimd.window,
      backpressureEvents: aimd.stats.backpressureEvents,
      rollingChecksum,
    },
    kvSpill: {
      pagesPerLayer: kvSpillPages,
      spilledBlocks: spilledKvKappas.length,
      writeBytes: kvSpillWriteBytes,
      readBytes: kvSpillReadBytes,
      spillMs: Number(kvSpillMs.toFixed(2)),
    },
  };
}
