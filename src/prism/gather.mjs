import { receive, payloadReady, viewAddress } from './transport.mjs';
export { receive, payloadReady };
import { payloadKappa } from './payload.mjs';
import { equalKappa } from './simd.mjs';
import { address, modelKappa } from './admission.mjs';

// Resolve a verified catalog selection where it is consumed. A capability
// covers exactly one tensor. The browser composes its disjoint ranges into
// one Blob read. Only independently verified leaf bytes may reach GGML.
async function materialize(batch, source, prior, selected, missing, name, base, stride) {
  const {start, length, retention, frames} = batch;
  if (start !== base || !(source instanceof Blob) || source.size !== length ||
      length % stride || !Number.isSafeInteger(retention) || retention < 1 ||
      !Array.isArray(frames) || frames.length !== missing.length ||
      missing.length > retention) throw Error('Invalid expert extent');
  const started = performance.now();
  const known = new Map();
  for (const entry of prior?.values() ?? []) known.set(entry.payload,entry.bytes);
  const spans = new Map();
  for (const [i, offset] of missing.entries()) {
    const {payload, view} = frames[i];
    const relative = offset - start;
    if (relative > length - stride ||
        !equalKappa(view, viewAddress(payload,name,offset,stride,'expert'))) {
      throw Error('Expert view address mismatch');
    }
    if (!known.has(payload) && !spans.has(payload)) {
      spans.set(payload,source.slice(relative,relative+stride));
    }
  }
  const keys = [...spans.keys()];
  if (keys.length) {
    const bytes = new Uint8Array(await new Blob([...spans.values()]).arrayBuffer());
    if (bytes.length !== keys.length * stride) throw Error('Incomplete expert read');
    for (const [i, key] of keys.entries()) {
      const part = bytes.subarray(i*stride, (i+1)*stride);
      if (!equalKappa(payloadKappa(part), key)) throw Error('Qwen expert identity mismatch');
      // Independently owned leaves allow partial eviction without keeping
      // the entire read alive for one resident address.
      known.set(key, keys.length === 1 ? part : part.slice());
    }
  }
  for (const [i, offset] of missing.entries()) {
    const {payload,view} = frames[i];
    selected.set(offset,{bytes:known.get(payload),payload,view,retention});
  }
  return {keys, micros:Math.round((performance.now()-started)*1000)};
}

function retainedCount(entries) {
  return entries ? new Set(Array.from(entries.values(), v=>v.bytes)).size : 0;
}

// One instance per immutable worker snapshot. Only verified, privately owned
// buffers can enter the resident set. Never expose them as mutable views.
export function tensorGather(read, confirm) {
  const tensors = new Map();
  const sources = new Map();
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
    const response = missing.length ? await read(name, missing, stride, role) : [];
    await payloadReady;
    let frames, materialized;
    if (Array.isArray(response)) {
      frames = response;
      if (frames.length !== missing.length || (missing.length && sources.has(tensor))) {
        throw Error('Incomplete gather');
      }
      for (const [i, frame] of frames.entries()) {
        const bytes = receive(frame, name, missing[i], stride, role);
        selected.set(missing[i], { bytes, view: frame.view, retention: frame.retention });
      }
    } else {
      if (role !== 'expert' || !response || sources.has(tensor) === (response.source !== undefined))
        throw Error('Unexpected expert capability');
      const source = sources.has(tensor) ? sources.get(tensor) : response.source;
      materialized = await materialize(response,source,prior,selected,missing,name,base,stride);
      sources.set(tensor,source);
      frames = response.frames;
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
    residentBytes += (retainedCount(next) - retainedCount(prior)) * stride;
    tensors.set(tensor, next);
    confirm({ role, stride, count: offsets.length, views: frames.map(f => f.view), residentBytes, materialized });
  };
}
