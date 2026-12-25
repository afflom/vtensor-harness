import {
  ARENA_BYTES,
  RING_REGION_OFFSET,
  RING_SLOTS,
  SLOT_BYTES,
  SLOT_STATE,
  PROBE_STATUS,
} from '../protocol/constants.mjs';

/**
 * Slot-addressed ring arena implementing the 4 uor.wasm-host.abi.v3 host operations:
 *   kappa_probe, ring_prefetch, ring_wait, ring_release
 *
 * Supports both SharedArrayBuffer (browser COOP/COEP) and ArrayBuffer (Node tests).
 */
export class RingArena {
  constructor({
    arenaBytes = ARENA_BYTES,
    ringOffset = RING_REGION_OFFSET,
    ringSlots = RING_SLOTS,
    slotBytes = SLOT_BYTES,
    useShared = typeof SharedArrayBuffer !== 'undefined',
    l2Probe = null,
    tileLoader = null,
  } = {}) {
    if (ringOffset + ringSlots * slotBytes > arenaBytes) {
      throw new Error('Ring region exceeds arenaBytes');
    }
    this.arenaBytes = arenaBytes;
    this.ringOffset = ringOffset;
    this.ringSlots = ringSlots;
    this.slotBytes = slotBytes;
    this.buffer = useShared ? new SharedArrayBuffer(arenaBytes) : new ArrayBuffer(arenaBytes);
    this.bytes = new Uint8Array(this.buffer);

    this.l2Probe = l2Probe;
    this.tileLoader = tileLoader;

    this.slots = Array.from({ length: ringSlots }, (_, id) => ({
      id,
      offset: ringOffset + id * slotBytes,
      state: SLOT_STATE.FREE,
      kappa: null,
      byteLength: 0,
      refCount: 0,
      lastUsedTick: 0,
      pending: null,
    }));

    this.kappaToSlot = new Map();
    this.tick = 0;
    this.metrics = {
      l1Hits: 0,
      l2Hits: 0,
      misses: 0,
      evictions: 0,
      totalWaitMs: 0,
      waitSamplesMs: [],
    };
  }

  kappa_probe(kappa) {
    const slotId = this.kappaToSlot.get(kappa);
    if (slotId !== undefined) {
      const slot = this.slots[slotId];
      if (slot.state === SLOT_STATE.READY || slot.state === SLOT_STATE.IN_USE || slot.state === SLOT_STATE.PREFETCHING) {
        return PROBE_STATUS.L1_RING;
      }
    }
    if (this.l2Probe && this.l2Probe(kappa)) {
      return PROBE_STATUS.L2_OPFS;
    }
    return PROBE_STATUS.MISS;
  }

  _allocateSlot() {
    let victim = null;
    for (const slot of this.slots) {
      if (slot.state === SLOT_STATE.FREE) {
        return slot;
      }
      if (slot.state === SLOT_STATE.READY && slot.refCount === 0) {
        if (!victim || slot.lastUsedTick < victim.lastUsedTick) {
          victim = slot;
        }
      }
    }
    if (!victim) {
      throw new Error('RingArena exhausted: all slots pinned or prefetching');
    }
    if (victim.kappa) {
      this.kappaToSlot.delete(victim.kappa);
    }
    victim.kappa = null;
    victim.byteLength = 0;
    victim.state = SLOT_STATE.FREE;
    this.metrics.evictions += 1;
    return victim;
  }

  ring_prefetch(kappa, byteLength) {
    if (byteLength > this.slotBytes) {
      throw new Error(`Tile ${kappa} (${byteLength} B) exceeds slotBytes (${this.slotBytes} B)`);
    }
    const existingId = this.kappaToSlot.get(kappa);
    if (existingId !== undefined) {
      const existing = this.slots[existingId];
      existing.lastUsedTick = ++this.tick;
      this.metrics.l1Hits += 1;
      return existingId;
    }

    const slot = this._allocateSlot();
    slot.kappa = kappa;
    slot.byteLength = byteLength;
    slot.state = SLOT_STATE.PREFETCHING;
    slot.lastUsedTick = ++this.tick;
    this.kappaToSlot.set(kappa, slot.id);

    const view = new Uint8Array(this.buffer, slot.offset, byteLength);
    if (this.tileLoader) {
      slot.pending = Promise.resolve(this.tileLoader(kappa, view, slot))
        .then((writtenBytes) => {
          slot.byteLength = writtenBytes ?? byteLength;
          slot.state = SLOT_STATE.READY;
          slot.pending = null;
          this.metrics.l2Hits += 1;
          return slot.id;
        })
        .catch((err) => {
          slot.state = SLOT_STATE.ERROR;
          slot.pending = null;
          this.metrics.misses += 1;
          throw err;
        });
    } else {
      slot.state = SLOT_STATE.READY;
      slot.pending = null;
    }

    return slot.id;
  }

  async ring_wait(slotId) {
    const slot = this.slots[slotId];
    if (!slot) throw new Error(`Invalid slotId ${slotId}`);
    const t0 = performance.now();
    if (slot.pending) {
      await slot.pending;
    }
    const dt = performance.now() - t0;
    this.metrics.totalWaitMs += dt;
    this.metrics.waitSamplesMs.push(dt);
    if (slot.state === SLOT_STATE.ERROR) {
      throw new Error(`Slot ${slotId} failed to load tile ${slot.kappa}`);
    }
    slot.state = SLOT_STATE.IN_USE;
    slot.refCount += 1;
    slot.lastUsedTick = ++this.tick;
    return {
      slotId: slot.id,
      offset: slot.offset,
      byteLength: slot.byteLength,
      stallMs: dt,
    };
  }

  ring_release(slotId) {
    const slot = this.slots[slotId];
    if (!slot) throw new Error(`Invalid slotId ${slotId}`);
    slot.refCount = Math.max(0, slot.refCount - 1);
    if (slot.refCount === 0 && slot.state === SLOT_STATE.IN_USE) {
      slot.state = SLOT_STATE.READY;
    }
    slot.lastUsedTick = ++this.tick;
  }
}
