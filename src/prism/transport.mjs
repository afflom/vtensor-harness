import { equalKappa } from './simd.mjs';
export { payloadReady } from './payload.mjs';
import { payloadKappa as kappa } from '../prism/payload.mjs';
import { address, modelKappa } from './admission.mjs';

// The payload is location independent. Its view also commits to the request
// coordinates so a valid frame cannot be replayed at a different offset.
export function frame(buffer, name, offset, requested, role = 'weight') {
  return addressedFrame(buffer, kappa(new Uint8Array(buffer)), name, offset, requested, role);
}

// Only the sender owns the pinned tile. The receiving worker always derives
// the payload from its own bytes, even when the sender already has the address.
export function addressedFrame(buffer, payload, name, offset, requested, role = 'weight') {
  const view = viewAddress(payload, name, offset, requested, role, buffer.byteLength);
  return { buffer, payload, view };
}

export function viewAddress(payload, name, offset, requested, role, length = requested) {
  return address({ modelKappa, payload, name, offset, requested, role, length });
}

export function receive(message, name, offset, requested, role = 'weight') {
  if (!(message?.buffer instanceof ArrayBuffer) || message.buffer.byteLength > requested ||
      (role !== 'weight' && message.buffer.byteLength !== requested)) {
    throw new Error('Invalid weight frame');
  }
  const expected = frame(message.buffer, name, offset, requested, role);
  if (!equalKappa(message.payload, expected.payload) || !equalKappa(message.view, expected.view)) {
    throw new Error('Weight frame address mismatch');
  }
  return new Uint8Array(message.buffer);
}
