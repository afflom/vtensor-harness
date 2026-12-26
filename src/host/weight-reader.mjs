export { measure } from '../prism/weights.mjs';
import { sequenceGrants } from '../prism/grant.mjs';
import { payloadReady } from '../prism/payload.mjs';
import { checkPage } from '../prism/paging.mjs';
export { planPages, pageOptions, paging } from '../prism/paging.mjs';
import { browserLimits } from '../prism/browser.mjs';
export { browserLimits, needsSharedMemory, admitBrowser } from '../prism/browser.mjs';
import { KappaStore } from './kappa-store.mjs';
import { frame } from '../prism/transport.mjs';
import { debit } from '../prism/admission.mjs';
import { RingArena } from './ring-arena.mjs';
import { VTensorAdapter } from './vtensor-adapter.mjs';
import { CreditAimdController } from '../protocol/credit-aimd.mjs';
import { DEFAULT_AIMD, RING_SLOTS, SLOT_BYTES, RING_REGION_OFFSET } from '../protocol/constants.mjs';

export async function createWeightReader(wasm, geometry = {}, budgets = {}, pages = null, weights) {
  const { ringSlots = RING_SLOTS, slotBytes = SLOT_BYTES, ringOffset = RING_REGION_OFFSET } = geometry;
  if (ringSlots > browserLimits.occupancyBits) throw new RangeError('vRAM occupancy supports at most ' + browserLimits.occupancyBits + ' slots');
  const capacity = ringSlots * slotBytes;
  debit('storageBytes', budgets.storageBytes ?? capacity, capacity);
  await payloadReady;
  const store = new KappaStore();
  const pending = new Map();
  const arena = new RingArena({
    useWasm: true, ringSlots, slotBytes, ringOffset, arenaBytes: ringOffset + capacity,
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
  const reserve = weights && sequenceGrants(weights, budgets.outputTokens);
  let delivered = 0;
  const paged = { expert: 0, row: 0, bytes: 0 };
  let occupied = 0n;

  async function transfer(blob, offset, size, role) {
    if (role) await checkPage(role, offset, size, blob, pages);
    if (![offset, size].every(Number.isSafeInteger) || offset < 0 || size < 0 || offset > blob.size) {
      throw new RangeError('Invalid weight range');
    }

    // The worker can ask for read-ahead past EOF. Return just the remaining bytes.
    const end = offset + Math.min(size, blob.size - offset);
    debit('transportBytes', budgets.transportBytes ?? size, end - offset);
    const out = new Uint8Array(end - offset);
    const base = role ? offset : 0;
    let tile = Math.floor((offset - base) / slotBytes);
    const limit = Math.ceil((end - base) / slotBytes);
    while (tile < limit && out.length) {
      const count = kernels.uor_advise_read_window(limit - tile, credits.availableCredits(), false);
      if (count < 1 || count > ringSlots) throw new Error('Invalid vRAM read window');
      const jobs = Array.from({ length: count }, async () => {
        const start = base + tile++ * slotBytes;
        const tileLength = Math.min(slotBytes, (role ? end : blob.size) - start);
        credits.onDispatch();
        let pinned, key;
        try {
          const entry = await store.identify(blob, start, tileLength);
          key = entry.key;
          if (entry.bytes) pending.set(key, entry.bytes);
          const id = arena.ring_prefetch(key, tileLength);
          pinned = await arena.ring_wait(id);
          occupied = kernels.uor_ring_occupancy_set(occupied, id, true);
          const begin = Math.max(offset, start);
          const length = Math.min(end, start + pinned.byteLength) - begin;
          // vTensor returns the address for this subrange of the pinned slot.
          out.set(arena.slotView(id, begin - start, length), begin - offset);
          if (pinned.stallMs > credits.stallThresholdMs) credits.onBackpressure();
          else credits.onConfirm(pinned);
        } catch (error) {
          credits.onReject();
          throw error;
        } finally {
          if (key) pending.delete(key);
          if (pinned) {
            arena.ring_release(pinned.slotId);
            if (!arena.slots[pinned.slotId].refCount) {
              occupied = kernels.uor_ring_occupancy_set(occupied, pinned.slotId, false);
            }
          }
        }
      });
      const results = await Promise.allSettled(jobs);
      const failed = results.find(r => r.status === 'rejected');
      if (failed) throw failed.reason;
      if (!kernels.uor_ring_is_empty(occupied)) throw new Error('Unreleased weight slot');
    }
    delivered += out.length;
    if (role) { paged[role]++; paged.bytes += out.length; }
    return out.buffer;
  }

  // Serialize worker requests, with bounded concurrent tiles inside each wave.
  let tail = Promise.resolve();
  let failed;
  const read = (blob, offset, size, role) => {
    const job = tail.then(() => {
      if (failed) throw new Error('Weight reader closed after failed transfer', { cause: failed });
      return transfer(blob, offset, size, role);
    });
    tail = job.then(() => {}, error => { failed ??= error; });
    return job;
  };
  return {
    read,
    async send(blob, offset, size, name, role) {
      return frame(await read(blob, offset, size, role), name, offset, size, role);
    },
    grant(request, context) {
      if (failed) throw Error('Weight reader closed after failed transfer');
      if (!delivered) throw new Error('Model has no addressed weights');
      if (!reserve) throw Error('Unbound model identity');
      const before = { ...paged };
      return reserve(request, context, () => {
        if (pages) return { expert: paged.expert - before.expert, row: paged.row - before.row, bytes: paged.bytes - before.bytes };
      });
    },
    stats: () => ({ ...store.stats(), failed: Boolean(failed), delivered, paged: { ...paged }, hits: arena.metrics.l1Hits, reads: arena.metrics.l2Hits,
      stalls: credits.stats.backpressureEvents, inFlight: credits.inFlight })
  };
}
