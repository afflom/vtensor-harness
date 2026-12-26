import { RingArena } from './ring-arena.mjs';
import { VTensorAdapter } from './vtensor-adapter.mjs';
import { CreditAimdController } from '../protocol/credit-aimd.mjs';
import { DEFAULT_AIMD, RING_SLOTS, SLOT_BYTES, RING_REGION_OFFSET } from '../protocol/constants.mjs';

// The GGUF cache already owns immutable, file-backed blobs. Use their live
// identity and tile index as a session key. Only UORC objects carry a kappa.
export async function createWeightReader(wasm, geometry = {}) {
  const { ringSlots = RING_SLOTS, slotBytes = SLOT_BYTES, ringOffset = RING_REGION_OFFSET } = geometry;
  if (ringSlots > 64) throw new RangeError('vRAM occupancy supports at most 64 slots');
  const pending = new Map();
  const arena = new RingArena({
    useWasm: true, ringSlots, slotBytes, ringOffset, arenaBytes: ringOffset + ringSlots * slotBytes,
    async tileLoader(key, view) {
      const { blob, start } = pending.get(key);
      const data = await blob.slice(start, start + view.length).arrayBuffer();
      if (data.byteLength !== view.length) throw new Error('Incomplete weight tile');
      view.set(new Uint8Array(data));
      return data.byteLength;
    }
  });
  const adapter = new VTensorAdapter({ arena });
  await adapter.loadWasm(wasm);
  const kernels = adapter.wasmInstance.exports;
  const credits = new CreditAimdController({
    initialCredits: Math.min(ringSlots, DEFAULT_AIMD.initialCredits),
    maxCredits: Math.min(ringSlots, DEFAULT_AIMD.maxCredits)
  });
  const files = new WeakMap();
  let sequence = 0;
  let delivered = 0;
  let occupied = 0n;

  async function transfer(blob, offset, size) {
    if (![offset, size].every(Number.isSafeInteger) || offset < 0 || size < 0 || offset > blob.size) {
      throw new RangeError('Invalid weight range');
    }
    if (!files.has(blob)) files.set(blob, ++sequence);
    // The worker can ask for read-ahead past EOF. Return just the remaining bytes.
    const end = offset + Math.min(size, blob.size - offset);
    const out = new Uint8Array(end - offset);
    let tile = Math.floor(offset / slotBytes);
    const limit = Math.ceil(end / slotBytes);
    while (tile < limit && out.length) {
      const count = kernels.uor_advise_read_window(limit - tile, credits.availableCredits(), false);
      if (count < 1 || count > ringSlots) throw new Error('Invalid vRAM read window');
      const jobs = Array.from({ length: count }, async () => {
        const start = tile++ * slotBytes;
        const key = files.get(blob) + '/' + start;
        pending.set(key, { blob, start });
        credits.onDispatch();
        let pinned;
        try {
          const id = arena.ring_prefetch(key, Math.min(slotBytes, blob.size - start));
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
          pending.delete(key);
          if (pinned) {
            arena.ring_release(pinned.slotId);
            occupied = kernels.uor_ring_occupancy_set(occupied, pinned.slotId, false);
          }
        }
      });
      const results = await Promise.allSettled(jobs);
      const failed = results.find(r => r.status === 'rejected');
      if (failed) throw failed.reason;
      if (!kernels.uor_ring_is_empty(occupied)) throw new Error('Unreleased weight slot');
    }
    delivered += out.length;
    return out.buffer;
  }

  // Serialize worker requests, with bounded concurrent tiles inside each wave.
  let tail = Promise.resolve();
  return {
    read(blob, offset, size) {
      tail = tail.then(() => transfer(blob, offset, size));
      return tail;
    },
    stats: () => ({ delivered, hits: arena.metrics.l1Hits, reads: arena.metrics.l2Hits,
      stalls: credits.stats.backpressureEvents, inFlight: credits.inFlight })
  };
}
