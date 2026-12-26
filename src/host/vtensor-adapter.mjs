import { bridgeIdentity } from '../prism/simd.mjs';
import model from '../../prism/harness-model.json' with { type: 'json' };

const { projectionQuote, benchmark } = model.facets.desiredState.execution;

// Compute and addressing both require the bound vTensor module.
export class VTensorAdapter {
  constructor({ arena }) {
    this.arena = arena;
    this.mode = null;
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
    if (!bridgeIdentity(wasmBytes)) throw new Error('vTensor bridge identity mismatch');
    const { instance } = await WebAssembly.instantiate(wasmBytes, { env: { memory: arena.memory } });
    const kernels = instance.exports;
    for (const name of model.facets.api.browser.bridgeExports) {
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

  assertPinned({ slotId, offset, byteLength }) {
    if (!this.wasmInstance) throw new Error('Unbound vTensor WASM runtime');
    const arena = this.arena;
    const slot = arena.slots[slotId];
    if (!slot?.refCount || offset !== slot.offset || byteLength !== slot.byteLength) {
      throw new Error('Expected a pinned vTensor slot');
    }
  }

  quote(slot) {
    this.assertPinned(slot);
    return this.wasmInstance.exports[projectionQuote](slot.byteLength);
  }

  executeOnSlot(info) {
    this.assertPinned(info);
    const arena = this.arena;
    const { slotId, byteLength } = info;
    const t0 = performance.now();
    const checksum = this.wasmInstance.exports[benchmark](
      arena.ringOffset, arena.slotBytes, arena.ringSlots, slotId, byteLength
    );
    this.invocations++;
    this.weightsProcessedBytes += byteLength;
    return { checksum, computeMs: performance.now() - t0 };
  }
}
