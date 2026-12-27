import { declaredArchitecture, dimension } from './context.mjs';
import { address } from './admission.mjs';
import graph from '../../prism/harness-model.json' with { type:'json' };

export const prediction = graph.facets.desiredState.execution.prediction;
export const partition = Object.freeze({ ...prediction.roles, role: prediction.role });

// Resolve the checkpoint partition during the same ordered pass that binds
// page extents. Only the target consumes routed views and worker storage.
export function blockInventory(header) {
  const architecture = declaredArchitecture(header);
  const blocks = dimension(header, architecture + '.block_count');
  const nextn = dimension(header, architecture + '.nextn_predict_layers');
  const trunk = blocks - nextn;
  if (trunk <= 0) throw Error('Invalid NextN block partition');
  const seen = new Set(), heads = new Set(), extents = [];
  let bytes = 0;
  return {
    deferred(shard, t, start, length) {
      const match = /^blk\.(\d+)\.(.+)$/.exec(t.name);
      if (!match) return false;
      const block = Number(match[1]);
      if (block >= blocks) throw Error('Invalid Qwen block address');
      seen.add(block);
      if (match[2].startsWith('nextn.')) {
        if (block < trunk) throw Error('Misplaced NextN tensor');
        if (match[2] === 'nextn.eh_proj.weight') heads.add(block);
      }
      if (block < trunk) return false;
      bytes += length;
      extents.push([shard,t.name,start,start+length,address([...t.raw])]);
      return true;
    },
    finish() {
      if (seen.size !== blocks || heads.size !== nextn || !Number.isSafeInteger(bytes)) {
        throw Error('Incomplete Qwen block partition');
      }
      return Object.freeze({trunk, nextn, tensors:extents.length, bytes, digest:address(extents)});
    },
  };
}

export function* extents(h, size, names) {
  const sorted = h.tensors.toSorted((a,b) => a.offset-b.offset);
  for (const [i,t] of sorted.entries()) {
    if (names.has(t.name)) throw Error('Duplicate GGUF tensor');
    names.add(t.name);
    const start = h.dataStart + t.offset;
    const end = i+1 < sorted.length ? h.dataStart + sorted[i+1].offset : size;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
        start < h.dataStart || end <= start || end > size || t.offset % h.alignment) {
      throw Error('Invalid GGUF extent');
    }
    yield {t, start, bytes:end-start};
  }
}

export function inventory(headers) {
  const blocks = blockInventory(headers[0].header);
  const names = new Set();
  for (const [shard,{header,size}] of headers.entries()) {
    for (const {t,start,bytes} of extents(header,size,names)) blocks.deferred(shard,t,start,bytes);
  }
  return blocks.finish();
}
