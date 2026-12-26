import { address } from './admission.mjs';
import { measure } from './weights.mjs';
import { equalKappa } from './simd.mjs';

// Dense bytes and headers are verified up front. The exact set of excluded
// intervals, tensor names and ordered leaf identities is bound by the graph.
export async function verifyExtents(blobs, catalog, expected, signal) {
  if (!equalKappa(expected.catalog, address(catalog)) || !equalKappa(expected.root, catalog.root) ||
      blobs.length !== catalog.shards.length) throw Error('Unbound Qwen catalog');
  const experts = new Map();
  let verifiedBytes = 0;
  for (const [i, blob] of blobs.entries()) {
    const { fixed, entries } = catalog.shards[i];
    let cursor = 0;
    const parts = [];
    for (const {name,start,stride,leaves} of entries) {
      const end = start + stride * expected.count;
      if (!Number.isSafeInteger(start) || start < cursor || !Number.isSafeInteger(stride) || stride <= 0 ||
          !Number.isSafeInteger(end) || end > blob.size || experts.has(name)) throw Error('Invalid expert catalog');
      const binary = atob(leaves);
      const digestSize = (fixed.length - 'blake3:'.length) / 2;
      if (binary.length !== expected.count * digestSize) throw Error('Incomplete expert catalog');
      experts.set(name, { shard:i, start, stride, units:expected.count, leaf(index) {
        if (!Number.isInteger(index) || index < 0 || index >= expected.count) throw Error('Invalid expert index');
        let hex = '';
        for (let j = index*digestSize; j < (index+1)*digestSize; ++j)
          hex += binary.charCodeAt(j).toString(16).padStart(2,'0');
        return 'blake3:' + hex;
      }});
      if (start !== cursor) parts.push(blob.slice(cursor,start));
      cursor = end;
    }
    if (cursor < blob.size) parts.push(blob.slice(cursor));
    const dense = new Blob(parts);
    const result = await measure(dense.stream(), dense.size, signal);
    if (!equalKappa(result.kappa, fixed)) throw Error('Qwen fixed extent identity mismatch');
    verifiedBytes += result.bytes;
  }
  return { experts, verifiedBytes, catalog: expected.catalog };
}
