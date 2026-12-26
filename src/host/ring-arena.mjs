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
    useWasm = false,
    l2Probe = null,
    tileLoader = null,
    collectWaitSamples = false,
    packTiles = false,
  } = {}) {
    if (![arenaBytes, ringOffset, ringSlots, slotBytes].every(Number.isSafeInteger) ||
        slotBytes < 1 || ringSlots < 1 || ringOffset < 0 || arenaBytes > 0xffffffff) {
      throw new RangeError('Invalid ring geometry');
    }
    if (ringOffset + ringSlots * slotBytes > arenaBytes) {
      throw new Error('Ring region exceeds arenaBytes');
    }
    this.arenaBytes = arenaBytes;
    this.ringOffset = ringOffset;
    this.ringSlots = ringSlots;
    this.slotBytes = slotBytes;
    const pages = Math.ceil(arenaBytes / 65536);
    this.memory = useWasm ? new WebAssembly.Memory({ initial: pages, maximum: pages }) : null;
    this.buffer = this.memory?.buffer ?? (useShared ? new SharedArrayBuffer(arenaBytes) : new ArrayBuffer(arenaBytes));
    this.bytes = new Uint8Array(this.buffer);

    this.l2Probe = l2Probe;
    this.tileLoader = tileLoader;
    this.packTiles = packTiles;

    this.slots = Array.from({ length: ringSlots }, (_, id) => ({
      id,
      offset: ringOffset + id * slotBytes,
      state: SLOT_STATE.FREE,
      kappa: null,
      extents: new Map(),
      byteLength: 0,
      refCount: 0,
      reservations: 0,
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
      packedTiles: 0,
      totalWaitMs: 0,
      waitSamplesMs: collectWaitSamples ? [] : null,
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
      if (slot.state === SLOT_STATE.READY && slot.refCount === 0 && slot.reservations === 0) {
        if (!victim || slot.lastUsedTick < victim.lastUsedTick) {
          victim = slot;
        }
      }
    }
    if (!victim) {
      throw new Error('RingArena exhausted: all slots pinned or prefetching');
    }
    for (const key of victim.extents.keys()) this.kappaToSlot.delete(key);
    victim.extents.clear();
    victim.kappa = null;
    victim.byteLength = 0;
    victim.state = SLOT_STATE.FREE;
    this.metrics.evictions += 1;
    return victim;
  }

  ring_prefetch(kappa, byteLength) {
    if (!Number.isSafeInteger(byteLength) || byteLength < 0 || byteLength > this.slotBytes) {
      throw new Error(`Tile ${kappa} (${byteLength} B) exceeds slotBytes (${this.slotBytes} B)`);
    }
    const existingId = this.kappaToSlot.get(kappa);
    if (existingId !== undefined) {
      const existing = this.slots[existingId];
      if (existing.extents.get(kappa)?.byteLength !== byteLength) throw new Error('Inconsistent cached tile length');
      existing.reservations++;
      existing.lastUsedTick = ++this.tick;
      this.metrics.l1Hits += 1;
      return existingId;
    }

    // Several independent κ extents may share a physical vRAM slot.
    // Never append to a pinned, reserved or in-flight slot. Reclaiming a
    // slot invalidates its whole index before any of its bytes are reused.
    let slot;
    if (this.packTiles && byteLength < this.slotBytes) {
      for (const candidate of this.slots) {
        if (candidate.state !== SLOT_STATE.READY || candidate.refCount || candidate.reservations ||
            candidate.byteLength > this.slotBytes - byteLength) continue;
        if (!slot || slot.byteLength < candidate.byteLength) slot = candidate;
      }
    }
    if (slot) this.metrics.packedTiles++;
    else slot = this._allocateSlot();
    const start = slot.byteLength;
    slot.extents.set(kappa, { start, byteLength });
    // A completed prefetch can still be waiting in an AIMD queue. It may
    // not be reused until every pending consumer has taken its reference.
    slot.reservations = 1;
    slot.kappa = slot.extents.size === 1 ? kappa : null;
    slot.byteLength += byteLength;
    slot.state = SLOT_STATE.PREFETCHING;
    slot.lastUsedTick = ++this.tick;
    this.kappaToSlot.set(kappa, slot.id);

    const view = this.slotView(slot.id, start, byteLength);
    if (this.tileLoader) {
      slot.pending = Promise.resolve().then(() => this.tileLoader(kappa, view, slot))
        .then((writtenBytes) => {
          if (writtenBytes != null && writtenBytes !== byteLength) throw new Error('Incomplete tile read');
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

  slotView(id, offset, length) {
    const slot = this.slots[id];
    if (!slot || ![id, offset, length].every(Number.isSafeInteger) ||
        offset < 0 || length < 0 || offset + length > slot.byteLength) {
      throw new RangeError('Outside resident tile');
    }
    const address = this.resolveAddress ? this.resolveAddress(id, offset, length) : slot.offset + offset;
    return new Uint8Array(this.buffer, address, length);
  }

  async ring_wait(slotId, key) {
    const slot = this.slots[slotId];
    if (!slot) throw new Error(`Invalid slotId ${slotId}`);
    if (slot.state === SLOT_STATE.FREE) throw new Error('Unassigned ring slot');
    const extent = slot.extents.get(key ?? slot.kappa);
    if (!extent) throw new Error('Unbound tile in vRAM slot');
    const t0 = performance.now();
    if (slot.pending) {
      await slot.pending;
    }
    const dt = performance.now() - t0;
    this.metrics.totalWaitMs += dt;
    this.metrics.waitSamplesMs?.push(dt);
    if (slot.state === SLOT_STATE.ERROR) {
      throw new Error(`Slot ${slotId} failed to load tile ${slot.kappa}`);
    }
    if (slot.reservations > 0) slot.reservations--;
    slot.state = SLOT_STATE.IN_USE;
    slot.refCount += 1;
    slot.lastUsedTick = ++this.tick;
    return {
      slotId: slot.id,
      offset: slot.offset + extent.start,
      byteLength: extent.byteLength,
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
