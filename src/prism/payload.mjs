import { createBLAKE3 } from '../../node_modules/hash-wasm/dist/index.esm.js';
import { kappa } from '../../node_modules/prism-code/src/blake3.mjs';

// One independent hasher per worker. Check the implementation before accepting any frames.
// The SIMD-independent WASM implementation must agree before it can take over.
let blake3;
export const payloadReady = createBLAKE3().then(hasher => {
  const vector = Uint8Array.from({length: 32769}, (_, i) => i);
  if ('blake3:' + hasher.init().update(vector).digest() !== kappa(vector)) {
    throw new Error('Prism payload address mismatch');
  }
  blake3 = hasher;
});
export function payloadKappa(bytes) {
  if (!blake3) throw new Error('Prism payload runtime is not ready');
  return 'blake3:' + blake3.init().update(bytes).digest();
}
