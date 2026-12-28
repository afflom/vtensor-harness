import { isLabel } from '../../node_modules/prism-code/src/uorc.mjs';
import { address } from './admission.mjs';
import { measure } from './weights.mjs';
import { equalKappa } from './simd.mjs';

// Dense bytes and headers are verified up front. The exact set of excluded
// intervals, tensor names and ordered leaf identities is bound by the graph.
export function extentPlan(sizes, catalog, expected) {
  const {count} = expected;
  if (!equalKappa(expected.catalog, address(catalog)) || !equalKappa(expected.root, catalog.root) ||
      !Number.isSafeInteger(count) || count <= 0 || sizes.length !== catalog.shards.length) throw Error('Unbound Qwen catalog');
  const experts = new Map();
  const shards = sizes.map((size,i) => {
    const { fixed, entries } = catalog.shards[i];
    if (!isLabel(6,fixed) || !Number.isSafeInteger(size) || size <= 0) throw Error('Invalid shard');
    const ranges = [];
    let cursor = 0;
    const parts = [];
    for (const {name,start,stride,leaves} of entries) {
      const end = start + stride * count;
      if (!Number.isSafeInteger(start) || start < cursor || !Number.isSafeInteger(stride) || stride <= 0 ||
          !Number.isSafeInteger(end) || end > size || typeof name !== 'string' || !name || experts.has(name)) throw Error('Invalid expert catalog');
      const binary = atob(leaves);
      const digestSize = (fixed.length - 'blake3:'.length) / 2;
      if (binary.length !== count * digestSize) throw Error('Incomplete expert catalog');
      const entry = Object.freeze({ shard:i, start, stride, units:count, leaf(index) {
        if (!Number.isInteger(index) || index < 0 || index >= count) throw Error('Invalid expert index');
        let hex = '';
        for (let j = index*digestSize; j < (index+1)*digestSize; ++j)
          hex += binary.charCodeAt(j).toString(16).padStart(2,'0');
        return 'blake3:' + hex;
      }});
      experts.set(name,entry);
      ranges.push({...entry,name,end});
      if (start !== cursor) parts.push({start:cursor,end:start});
      cursor = end;
    }
    if (cursor < size) parts.push({start:cursor,end:size});
    return {fixed,parts,ranges};
  });
  return {experts,shards};
}

export async function verifyExtents(blobs, catalog, expected, signal) {
  const {experts,shards} = extentPlan(blobs.map(b=>b.size),catalog,expected);
  let verifiedBytes = 0;
  for (const [i, blob] of blobs.entries()) {
    const {fixed,parts} = shards[i];
    const dense = new Blob(parts.map(({start,end})=>blob.slice(start,end)));
    const result = await measure(dense.stream(), dense.size, signal);
    if (!equalKappa(result.kappa, fixed)) throw Error('Qwen fixed extent identity mismatch');
    verifiedBytes += result.bytes;
  }
  return { experts, verifiedBytes, catalog: expected.catalog };
}
