import { declaredArchitecture, dimension } from './context.mjs';
import { address, debit } from './admission.mjs';
import graph from '../../prism/harness-model.json' with { type:'json' };

export const prediction = graph.facets.desiredState.execution.prediction;

// The partition is defined by the checkpoint. Include physical shard addresses
// and encodings in the role digest, without decoding or copying a weight.
export function inventory(headers) {
  const header = headers[0].header;
  const architecture = declaredArchitecture(header);
  const blocks = dimension(header, architecture + '.block_count');
  const nextn = dimension(header, architecture + '.nextn_predict_layers');
  const trunk = blocks - nextn;
  if (trunk <= 0) throw Error('Invalid NextN block partition');
  const names = new Set(), seen = new Set(), heads = new Set(), extents = [];
  let bytes = 0;
  for (const [shard,{header:h,size}] of headers.entries()) {
    const sorted = h.tensors.toSorted((a,b)=>a.offset-b.offset);
    for (const [i,t] of sorted.entries()) {
      const match = /^blk\.(\d+)\.(.+)$/.exec(t.name);
      if (!match) continue;
      const block = Number(match[1]);
      if (block >= blocks || names.has(t.name)) throw Error('Invalid Qwen block address');
      names.add(t.name);
      seen.add(block);
      if (match[2].startsWith('nextn.')) {
        if (block < trunk) throw Error('Misplaced NextN tensor');
        if (match[2] === 'nextn.eh_proj.weight') heads.add(block);
      }
      if (block < trunk) continue;
      const start = h.dataStart + t.offset;
      const end = sorted[i+1] ? h.dataStart + sorted[i+1].offset : size;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
          start < h.dataStart || end <= start || end > size) throw Error('Invalid NextN extent');
      bytes += end - start;
      extents.push([shard,t.name,start,end,address([...t.raw])]);
    }
  }
  if (seen.size !== blocks || heads.size !== nextn || !Number.isSafeInteger(bytes)) {
    throw Error('Incomplete Qwen block partition');
  }
  return {trunk, nextn, tensors:extents.length, bytes, digest:address(extents)};
}

// Admit exactly one pass through the checkpoint's prediction heads per
// verification round. A target-only activation never constructs a draft KV.
export function predictionPlan(enabled = prediction.defaultEnabled) {
  if (typeof enabled !== 'boolean') throw Error('Invalid NextN selection');
  const {roles, engine} = prediction;
  if (!Number.isSafeInteger(roles.nextn) || roles.nextn <= 0) throw Error('Missing NextN heads');
  return Object.freeze({enabled, role:enabled ? 'draft' : 'deferred',
    depth:enabled ? roles.nextn : 0, engine:enabled ? engine : null, ...roles});
}

export function predictionOptions(enabled) {
  const mode = predictionPlan(enabled);
  return mode.enabled ? {spec_type:mode.engine, spec_draft_n_max:mode.depth} : {};
}

// The host reports cumulative counters. Accept only a coherent pair. A
// terminal timing record omits both fields for a round with zero proposals.
export function settleDraft(plan, timings, generated) {
  if (!timings) return null;
  const {draft_n: proposed, draft_n_accepted: accepted} = timings;
  if (proposed === undefined && accepted === undefined) {
    if (!plan?.enabled || timings.predicted_n === undefined) return null;
    return Object.freeze({proposed:0,accepted:0,rejected:0});
  }
  if (!plan?.enabled || ![proposed,accepted].every(n=>Number.isSafeInteger(n) && n>=0) ||
      accepted > proposed || accepted > generated) throw Error('Invalid NextN settlement');
  const rejected = debit('draftTokens',proposed,accepted);
  return Object.freeze({proposed,accepted,rejected});
}
