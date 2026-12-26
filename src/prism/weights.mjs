import { createBLAKE3 } from '../../node_modules/hash-wasm/dist/index.esm.js';
import { kappa } from '../../node_modules/prism-code/src/blake3.mjs';
import { debit } from './admission.mjs';
import { equalKappa } from './simd.mjs';

// Browser Blobs and native files are byte streams. Bind the same object even
// when the two hosts choose different read sizes or physical placements.
export async function measure(stream, expectedBytes, signal) {
  const hash = await createBLAKE3();
  const empty = new Uint8Array();
  if ('blake3:' + hash.init().update(empty).digest() !== kappa(empty)) throw Error('Invalid BLAKE3 provider');
  hash.init();
  let bytes = 0;
  for await (const block of stream) {
    signal?.throwIfAborted();
    if (!(block instanceof Uint8Array)) throw Error('Invalid Qwen block');
    debit('storageBytes',expectedBytes-bytes,block.byteLength);
    bytes += block.byteLength;
    hash.update(block);
  }
  if (bytes !== expectedBytes) throw Error('Incomplete Qwen extent');
  return { bytes, kappa: 'blake3:' + hash.digest() };
}

export async function verifyShard(stream, expected, signal) {
  const result = await measure(stream, expected.bytes, signal);
  if (!equalKappa(result.kappa, expected.kappa)) throw Error('Qwen shard identity mismatch');
  return result;
}
