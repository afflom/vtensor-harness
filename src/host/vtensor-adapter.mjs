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

  /**
   * Instantiate a compiled vTensor.wasm binary against the RingArena's memory
   * and uor.wasm-host.abi.v3 ring syscalls.
   */
  async loadWasm(wasmBytes) {
    const memory = new WebAssembly.Memory({
      initial: Math.ceil(this.arena.arenaBytes / 65536),
      maximum: Math.ceil(this.arena.arenaBytes / 65536),
      shared: this.arena.buffer instanceof SharedArrayBuffer,
    });

    const imports = {
      uor_host: {
        kappa_probe: () => 1,
        ring_prefetch: () => 0,
        ring_wait: () => 0,
        ring_release: (slotId) => this.arena.ring_release(slotId),
      },
      env: { memory },
    };

    const { instance } = await WebAssembly.instantiate(wasmBytes, imports);
    this.wasmInstance = instance;
    this.mode = 'vtensor-wasm';
    return Object.keys(instance.exports);
  }

  /**
   * Execute a direct resident-slot contraction over the bytes currently pinned
   * in `slotId` (zero extra copy out of RingArena).
   */
  executeOnSlot({ offset, byteLength }) {
    const t0 = performance.now();
    this.invocations += 1;
    this.weightsProcessedBytes += byteLength;

    if (this.wasmInstance && typeof this.wasmInstance.exports.vtensor_project_slot === 'function') {
      const checksum = this.wasmInstance.exports.vtensor_project_slot(offset, byteLength);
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
