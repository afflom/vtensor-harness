import { createVerifier } from './payload.mjs';
import { debit } from './admission.mjs';
import { equalKappa } from './simd.mjs';

// Browser Blobs and native files are byte streams. Bind the same object even
// when the two hosts choose different read sizes or physical placements.
export async function measure(stream, expectedBytes, signal) {
  const hash = await createVerifier();
  let bytes = 0;
  for await (const block of stream) {
    signal?.throwIfAborted();
    if (!(block instanceof Uint8Array)) throw Error('Invalid Qwen block');
    debit('storageBytes',expectedBytes-bytes,block.byteLength);
    bytes += block.byteLength;
    hash.update(block);
  }
  if (bytes !== expectedBytes) throw Error('Incomplete Qwen extent');
  return { bytes, kappa: hash.finish() };
}

export async function verifyShard(stream, expected, signal) {
  const result = await measure(stream, expected.bytes, signal);
  if (!equalKappa(result.kappa, expected.kappa)) throw Error('Qwen shard identity mismatch');
  return result;
}
