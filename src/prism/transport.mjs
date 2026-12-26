import { kappa } from '../../node_modules/prism-code/src/blake3.mjs';
import { address, modelKappa } from './admission.mjs';

// The payload is location independent. Its view also commits to the request
// coordinates so a valid frame cannot be replayed at a different offset.
export function frame(buffer, name, offset, requested) {
  const payload = kappa(new Uint8Array(buffer));
  const view = address({ modelKappa, payload, name, offset, requested, length: buffer.byteLength });
  return { buffer, payload, view };
}

export function receive(message, name, offset, requested) {
  if (!(message?.buffer instanceof ArrayBuffer) || message.buffer.byteLength > requested) {
    throw new Error('Invalid weight frame');
  }
  const expected = frame(message.buffer, name, offset, requested);
  if (message.payload !== expected.payload || message.view !== expected.view) {
    throw new Error('Weight frame address mismatch');
  }
  return new Uint8Array(message.buffer);
}
