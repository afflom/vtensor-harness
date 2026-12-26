/**
 * Pluggable compute adapter binding RingArena slots to either:
 *   1. A real vTensor WASM module (loaded with ABI v3 imports & shared linear memory), or
 *   2. A direct resident-slot 64-column signed projection kernel mirroring afflom/vRAM's
 *      projection API (`host/projection.c`) for immediate compute-vs-I/O overlap benchmarking.
 */
export class VTensorAdapter {
  constructor({ arena, mode = 'direct-projection', simulatedComputeMs = 0 } = {}) {
    this.arena = arena;
    this.mode = mode;
    this.simulatedComputeMs = simulatedComputeMs;
    this.wasmInstance = null;
    this.weightsProcessedBytes = 0;
    this.invocations = 0;
  }

  // The host owns the asynchronous ABI operations. The synchronous Rust
  // kernels must import the very same pages the provider fills.
  async loadWasm(wasmBytes) {
    const arena = this.arena;
    if (!arena?.memory || arena.memory.buffer !== arena.buffer) {
      throw new Error('vTensor requires a WASM-backed RingArena');
    }
    const { instance } = await WebAssembly.instantiate(wasmBytes, { env: { memory: arena.memory } });
    const kernels = instance.exports;
    for (const name of ['vtensor_slot_address', 'vtensor_project_slot', 'uor_advise_read_window',
      'uor_ring_occupancy_set', 'uor_ring_is_empty', 'vtensor_work_units']) {
      if (typeof kernels[name] !== 'function') throw new Error('Missing kernel ' + name);
    }
    const geometry = [arena.ringOffset, arena.slotBytes, arena.ringSlots];
    const resolve = (slot, offset, length) => {
      const address = kernels.vtensor_slot_address(...geometry, slot, offset, length) >>> 0;
      if (!address || address !== arena.slots[slot]?.offset + offset) {
        throw new RangeError('vTensor rejected ring region');
      }
      return address;
    };
    resolve(arena.ringSlots - 1, 0, arena.slotBytes);
    arena.resolveAddress = resolve;
    this.wasmInstance = instance;
    this.mode = 'vtensor-wasm';
    return Object.keys(kernels);
  }

  /**
   * Execute a direct resident-slot contraction over the bytes currently pinned
   * in `slotId` (zero extra copy out of RingArena).
   */
  executeOnSlot({ slotId, offset, byteLength }) {
    const t0 = performance.now();
    this.invocations += 1;
    this.weightsProcessedBytes += byteLength;

    if (this.wasmInstance) {
      const arena = this.arena;
      const slot = arena.slots[slotId];
      if (!slot?.refCount || offset !== slot.offset || byteLength !== slot.byteLength) {
        throw new Error('Expected a pinned vTensor slot');
      }
      const checksum = this.wasmInstance.exports.vtensor_project_slot(
        arena.ringOffset, arena.slotBytes, arena.ringSlots, slotId, byteLength
      );
      return { checksum, computeMs: performance.now() - t0 };
    }

    // Direct 64-column signed accumulation over resident slot bytes (mirrors vRAM projection.c)
    const view = new Uint8Array(this.arena.buffer, offset, byteLength);
    const accum = new Int32Array(64);
    const stride = Math.max(64, Math.floor(byteLength / 256) * 64);
    for (let i = 0; i < byteLength; i += stride) {
      const limit = Math.min(64, byteLength - i);
      for (let c = 0; c < limit; c += 1) {
        const v = view[i + c];
        accum[c] += (c & 1) ? -v : v;
      }
    }

    if (this.simulatedComputeMs > 0) {
      const deadline = t0 + this.simulatedComputeMs;
      while (performance.now() < deadline) {
        // Controlled busy-wait to calibrate compute-vs-OPFS overlap
      }
    }

    let checksum = 0;
    for (let c = 0; c < 64; c += 1) checksum = (checksum + accum[c]) | 0;
    return { checksum, computeMs: performance.now() - t0 };
  }
}
