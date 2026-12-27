import { receive, payloadReady } from './transport.mjs';
export { receive, payloadReady };
import { address, modelKappa } from './admission.mjs';

// One instance per immutable worker snapshot. Only verified, privately owned
// buffers can enter the resident set. Never expose them as mutable views.
export function tensorGather(read, confirm) {
  const tensors = new Map();
  let residentBytes = 0;
  return async (name, base, offsets, stride, role, heap, dest) => {
    if (!['expert','row'].includes(role) || !Number.isSafeInteger(base) || base < 0 ||
        !Number.isSafeInteger(stride) || stride < 1 || !Array.isArray(offsets) || !offsets.length ||
        !Number.isSafeInteger(dest) || dest < 0 || offsets.some(off =>
          !Number.isSafeInteger(off) || off < base || (off - base) % stride)) throw Error('Invalid gather');
    const tensor = address({ modelKappa, name, base, stride, role });
    const prior = tensors.get(tensor);
    const selected = new Map();
    const missing = [];
    for (const offset of offsets) {
      if (selected.has(offset)) continue;
      const entry = prior?.get(offset);
      selected.set(offset, entry);
      if (!entry) missing.push(offset);
    }
    const frames = missing.length ? await read(name, missing, stride, role) : [];
    if (!Array.isArray(frames) || frames.length !== missing.length) throw Error('Incomplete gather');
    await payloadReady;
    for (const [i, frame] of frames.entries()) {
      const bytes = receive(frame, name, missing[i], stride, role);
      selected.set(missing[i], { bytes, view: frame.view, retention: frame.retention });
    }
    // The final gather of a routed tensor may be narrower than its GGUF
    // routing width. Keep earlier verified views in the remaining slots.
    // PLE requests can span an entire batch of repeated n-gram addresses.
    const width = selected.get(offsets[0]).retention;
    if (!Number.isSafeInteger(width) || width < 1 ||
        [...selected.values()].some(v => v.retention !== width) ||
        (prior && prior.values().next().value.retention !== width) ||
        (role === 'expert' && selected.size > width)) throw Error('Invalid view residency');
    const next = new Map(prior);
    for (const offset of offsets) {
      next.delete(offset);
      next.set(offset, selected.get(offset));
      if (next.size > width) next.delete(next.keys().next().value);
    }
    // An awaited read may have grown the WASM heap. Reacquire before writing.
    const target = heap();
    if (dest + offsets.length * stride > target.length) throw Error('Gather outside workspace');
    for (const [i, offset] of offsets.entries()) target.set(selected.get(offset).bytes, dest + i * stride);
    residentBytes += (next.size - (prior?.size ?? 0)) * stride;
    tensors.set(tensor, next);
    confirm({ role, stride, count: offsets.length, views: frames.map(f => f.view), residentBytes });
  };
}
