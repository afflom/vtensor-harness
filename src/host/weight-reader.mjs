export { measure } from '../prism/weights.mjs';
import graph from '../../prism/harness-model.json' with { type: 'json' };
import { product } from '../prism/qwen.mjs';
export { browserHost } from '../prism/provider.mjs';
import { sequenceGrants } from '../prism/grant.mjs';
import { payloadReady, payloadKappa } from '../prism/payload.mjs';
import { equalKappa } from '../prism/simd.mjs';
import { checkPage, fixedExtent } from '../prism/paging.mjs';
export { planPages, pageOptions, paging } from '../prism/paging.mjs';
import { browserLimits } from '../prism/browser.mjs';
export { browserLimits, needsSharedMemory, admitBrowser } from '../prism/browser.mjs';
import { KappaStore } from './kappa-store.mjs';
import { addressedFrame, frame } from '../prism/transport.mjs';
import { debit } from '../prism/admission.mjs';
import { RingArena } from './ring-arena.mjs';
import { VTensorAdapter } from './vtensor-adapter.mjs';
import { CreditAimdController } from '../protocol/credit-aimd.mjs';
import { PROBE_STATUS, DEFAULT_AIMD, RING_SLOTS, SLOT_BYTES, RING_REGION_OFFSET } from '../protocol/constants.mjs';

export async function createWeightReader(wasm, geometry = {}, budgets = {}, pages = null, weights, activation) {
  if (weights === product.root && (!activation || geometry !== activation.ring || pages?.root !== weights))
    throw Error('Unbound browser activation');
  const reserve = weights && sequenceGrants(weights, budgets.outputTokens,
    graph.facets.desiredState.execution.browserGraph,activation);
  const { ringSlots = RING_SLOTS, slotBytes = SLOT_BYTES, ringOffset = RING_REGION_OFFSET } = geometry;
  if (ringSlots > browserLimits.occupancyBits) throw new RangeError('vRAM occupancy supports at most ' + browserLimits.occupancyBits + ' slots');
  const capacity = ringSlots * slotBytes;
  debit('storageBytes', budgets.storageBytes ?? capacity, capacity);
  await payloadReady;
  const store = new KappaStore();
  const pending = new Map();
  const arena = new RingArena({
    useWasm: true, packTiles: true, ringSlots, slotBytes, ringOffset, arenaBytes: ringOffset + capacity,
    async tileLoader(key, view) {
      const bytes = pending.get(key) ?? await store.resolve(key);
      view.set(bytes);
      return bytes.length;
    }
  });
  const adapter = new VTensorAdapter({ arena });
  await adapter.loadWasm(wasm);
  const kernels = adapter.wasmInstance.exports;
  const credits = new CreditAimdController({
    initialCredits: Math.min(ringSlots, DEFAULT_AIMD.initialCredits),
    maxCredits: Math.min(ringSlots, DEFAULT_AIMD.maxCredits)
  });
  let delivered = 0;
  let reusedAddressBytes = 0;
  const paged = { expert: 0, row: 0, bytes: 0 };
  let occupied = 0n;
  let pendingViews;
  let residentBytes = 0;
  const movement = { gathers: 0, gatheredBytes: 0, workerHits: 0, acceptedBytes: 0,
    waitMicros: 0, identifyMicros: 0, queueMicros: 0, addressHits: 0 };
  const counters = () => ({
    packedTiles: arena.metrics.packedTiles,
    hits: arena.metrics.l1Hits,
    reads: arena.metrics.l2Hits,
    stalls: credits.stats.backpressureEvents,
    reusedAddressBytes,
    ...store.stats(), ...movement,
  });

  async function stage(part, entry) {
    const { key } = entry;
    if (entry.known) movement.addressHits++;
    if (entry.bytes) pending.set(key, entry.bytes);
    let pinned;
    try {
      const id = arena.ring_prefetch(key, part.length);
      // Backpressure is a lack of room for another independent placement.
      // File latency alone says nothing about whether a slot is available.
      const saturated = arena.slots.every(s => s.refCount || s.reservations);
      pinned = await arena.ring_wait(id, key);
      occupied = kernels.uor_ring_occupancy_set(occupied, id, true);
      const relative = pinned.offset - arena.slots[id].offset + part.skip;
      part.target.set(arena.slotView(id, relative, part.take), part.dest);
      if (part.length === part.target.length && part.take === part.length) part.payload = key;
      return saturated;
    } finally {
      pending.delete(key);
      if (pinned) {
        arena.ring_release(pinned.slotId);
        if (!arena.slots[pinned.slotId].refCount) {
          occupied = kernels.uor_ring_occupancy_set(occupied, pinned.slotId, false);
        }
      }
    }
  }

  async function execute(blob, runs) {
    let cursor = 0;
    while (cursor < runs.length) {
      const count = kernels.uor_advise_read_window(runs.length - cursor, credits.availableCredits(), false);
      if (count < 1 || count > ringSlots) throw Error('Invalid vRAM read window');
      const jobs = Array.from({ length: count }, async () => {
        const run = runs[cursor++];
        const started = performance.now();
        credits.onDispatch();
        try {
          const entries = await store.identifyRun(blob, run);
          movement.identifyMicros += Math.round((performance.now() - started) * 1000);
          let blocked = false;
          for (const [i, part] of run.parts.entries()) {
            const saturated = await stage(part, entries[i]);
            blocked ||= saturated && cursor < runs.length;
          }
          const stallMs = performance.now() - started;
          movement.waitMicros += Math.round(stallMs * 1000);
          if (blocked) credits.onBackpressure();
          else credits.onConfirm();
        } catch (error) {
          credits.onReject();
          throw error;
        }
      });
      const results = await Promise.allSettled(jobs);
      const failed = results.find(r => r.status === 'rejected');
      if (failed) throw failed.reason;
      if (!kernels.uor_ring_is_empty(occupied)) throw Error('Unreleased weight slot');
    }
  }

  async function transfer(blob, offset, size, role) {
    const span = role && await checkPage(role, offset, size, blob, pages);
    if (![offset, size].every(Number.isSafeInteger) || offset < 0 || size < 0 || offset > blob.size)
      throw new RangeError('Invalid weight range');
    // The upstream stdio cache speculatively requests a whole block. Give
    // it a short read at the boundary, never an unverified expert byte.
    const {lower,upper} = role ? {lower:offset,upper:offset+size} : await fixedExtent(blob, offset, pages);
    const end = offset + Math.min(size, upper - offset);
    debit('transportBytes', budgets.transportBytes ?? size, end - offset);
    const target = new Uint8Array(end - offset);
    const runs = [];
    for (let start = Math.max(lower, offset - offset % slotBytes); target.length && start < end; start += slotBytes) {
      const length = Math.min(slotBytes, upper - start);
      const begin = Math.max(start, offset);
      const part = { start, length, target, dest: begin - offset, skip: begin - start,
        take: Math.min(end, start + length) - begin };
      runs.push({ start, length, parts:[part] });
    }
    await execute(blob, runs);
    if (span?.leaf) {
      const key = runs[0].parts[0].payload ?? payloadKappa(target);
      if (!equalKappa(key, span.leaf((offset - span.start) / size))) throw Error('Qwen expert identity mismatch');
    }
    delivered += target.length;
    if (role) { paged[role]++; paged.bytes += target.length; }
    return { buffer: target.buffer, payload: runs[0]?.parts[0].payload };
  }

  // The worker hands us only the unique, nonresident views of one tensor.
  async function gather(blob, offsets, stride, name, role) {
    if (pendingViews || !offsets.length || new Set(offsets).size !== offsets.length) throw Error('Invalid view batch');
    if (role === 'expert' && offsets.length > pages.routingWidth) throw Error('Invalid routing width');
    const bytes = offsets.length * stride;
    debit('transportBytes', budgets.transportBytes ?? bytes, bytes);
    const runs = [], parts = new Map();
    let tensor;
    for (const off of offsets.slice().sort((a,b) => a-b)) {
      const span = await checkPage(role, off, stride, blob, pages);
      if (tensor && span !== tensor) throw Error('Gather crosses tensor');
      tensor = span;
      const target = new Uint8Array(stride);
      const ordinal = (off - span.start) / stride;
      for (let dest = 0; dest < stride; dest += slotBytes) {
        const start = off + dest, length = Math.min(slotBytes, stride - dest);
        const part = { start, length, target, dest, skip: 0, take: length };
        if (!dest) parts.set(off, part);
        const key = store.lookup(blob, start, length);
        const resident = key && arena.kappa_probe(key) === PROBE_STATUS.L1_RING;
        const prev = runs.at(-1);
        const fits = prev && !prev.resident && !resident && prev.start + prev.length === start &&
          prev.length + length <= slotBytes;
        // Ordinals are relative to this tensor. The kernel needs only their
        // distance, so even a backing file larger than wasm32 stays exact.
        const action = kernels.uor_mixed_read_step(!prev, !!fits, 0, prev ? ordinal - prev.last : 0);
        if (action === 2 && fits) {
          prev.parts.push(part);
          prev.length += length;
          prev.last = ordinal;
        } else if (action === 0 || action === 1) {
          runs.push({ start, length, parts:[part], last:ordinal, resident });
        } else throw Error('Invalid vRAM mixed read');
      }
    }
    await execute(blob, runs);
    const frames = offsets.map(off => {
      const { target, payload } = parts.get(off);
      if (tensor.leaf && !equalKappa(payload ?? payloadKappa(target), tensor.leaf((off - tensor.start) / stride))) {
        throw Error('Qwen expert identity mismatch');
      }
      if (!payload) return frame(target.buffer, name, off, stride, role);
      reusedAddressBytes += stride;
      return addressedFrame(target.buffer, payload, name, off, stride, role);
    });
    if (role === 'row') for (const frame of frames) frame.retention = tensor.retention;
    delivered += bytes;
    pendingViews = { role, stride, views: frames.map(f => f.view) };
    return frames;
  }

  function confirm({ role, stride, count, views, residentBytes: retained }) {
    if (failed || !['expert','row'].includes(role) || !Number.isSafeInteger(count) || count < 1 ||
        !Number.isSafeInteger(stride) || stride < 1 || !Number.isSafeInteger(count * stride) ||
        !Number.isSafeInteger(retained) || retained < 0 || retained > pages.workerBytes || !Array.isArray(views) || count < views.length ||
        (pendingViews ? pendingViews.stride !== stride || pendingViews.role !== role ||
          pendingViews.views.length !== views.length || views.some((v,i) => v !== pendingViews.views[i]) : views.length)) {
      failed = Error('Invalid worker confirmation');
      throw failed;
    }
    pendingViews = undefined;
    residentBytes = retained;
    movement.gathers++;
    movement.acceptedBytes += views.length * stride;
    movement.gatheredBytes += count * stride;
    movement.workerHits += count - views.length;
    paged[role] += count;
    paged.bytes += count * stride;
  }

  // A worker can have one suspended request. Its physical runs share AIMD credits.
  let tail = Promise.resolve();
  let failed;
  const enqueue = (blob, offset, size, role, name) => {
    const queued = performance.now();
    const job = tail.then(() => {
      if (failed) throw new Error('Weight reader closed after failed transfer', { cause: failed });
      movement.queueMicros += Math.round((performance.now() - queued) * 1000);
      if (Array.isArray(offset)) return gather(blob, offset, size, name, role);
      return transfer(blob, offset, size, role);
    });
    tail = job.then(() => {}, error => { failed ??= error; });
    return job;
  };
  const reader = {
    async read(blob, offset, size, role) {
      return (await enqueue(blob, offset, size, role)).buffer;
    },
    async send(blob, offset, size, name, role) {
      if (Array.isArray(offset)) return enqueue(blob, offset, size, role, name);
      const { buffer, payload } = await enqueue(blob, offset, size, role);
      if (!payload) return frame(buffer, name, offset, size, role);
      reusedAddressBytes += buffer.byteLength;
      return addressedFrame(buffer, payload, name, offset, size, role);
    },
    grant(request, context) {
      if (failed) throw Error('Weight reader closed after failed transfer');
      if (!delivered) throw new Error('Model has no addressed weights');
      if (!reserve) throw Error('Unbound model identity');
      const before = { ...paged, ...counters() };
      return reserve(request, context, () => {
        if (!pages) return;
        const after = { ...paged, ...counters() };
        for (const name of Object.keys(after)) after[name] -= before[name];
        return { ...after, residentBytes, unconfirmed: pendingViews?.views.length ?? 0 };
      });
    },
    stats: () => ({ ...counters(), residentBytes, unconfirmed: pendingViews?.views.length ?? 0, failed: Boolean(failed), delivered,
      paged: { ...paged }, inFlight: credits.inFlight })
  };
  reader.send.confirm = confirm;
  return reader;
}
