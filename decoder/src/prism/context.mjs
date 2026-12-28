import graph from '../../prism/harness-model.json' with { type: 'json' };

export const contextPolicy = graph.facets.desiredState.execution.context;
const valid = n => Number.isSafeInteger(n) && n > 0 && n <= 0x7fffffff;

// The GGUF reader preserves the encoded key and type in each raw record.
export function field(header, key, type) {
  const entries = header.kvs.filter(k => k.key === key);
  if (entries.length !== 1) throw new Error('Expected one GGUF field ' + key);
  const { raw } = entries[0];
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const at = 8 + Number(view.getBigUint64(0, true));
  if (view.getUint32(at, true) !== type) throw new Error('Unexpected GGUF field type for ' + key);
  return new DataView(raw.buffer, raw.byteOffset + at + 4, raw.byteLength - at - 4);
}

export function declaredArchitecture(header) {
  const name = field(header, 'general.architecture', 8);
  const count = Number(name.getBigUint64(0, true));
  if (!count || count !== name.byteLength - 8) throw new Error('Invalid GGUF architecture');
  return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(name.buffer, name.byteOffset + 8, count));
}

const GGUF_UINT32 = 4; // gguf_type enum tag
export function dimension(header, key) {
  const value = field(header, key, GGUF_UINT32);
  if (value.byteLength !== Uint32Array.BYTES_PER_ELEMENT || !valid(value.getUint32(0,true))) {
    throw Error('Invalid GGUF dimension ' + key);
  }
  return value.getUint32(0,true);
}

export function expertWidth(header, architecture) {
  return dimension(header, architecture + '.expert_used_count');
}

// Qwen PLE has one set of heads per n-gram order starting with bigrams.
export function embeddingWidth(header, architecture) {
  const ngram = dimension(header, architecture + '.ple.ngram_size');
  const heads = dimension(header, architecture + '.ple.heads_per_ngram');
  const width = (ngram - 1) * heads;
  if (!valid(width)) throw Error('Invalid GGUF embedding width');
  return width;
}

export function declaredContext(header) {
  const architecture = declaredArchitecture(header);
  const length = field(header, contextPolicy.metadata.replace('{architecture}', architecture), GGUF_UINT32);
  const tokens = length.getUint32(0, true);
  if (length.byteLength !== 4 || !valid(tokens)) throw new Error('Invalid GGUF context');
  return tokens;
}

export function contextEvidence(options, info, declared) {
  const p = contextPolicy;
  return {
    contextPlan: p.source === 'GGUF' && p.mode === 'model' && options.n_ctx === p.modelContextArgument &&
      options.ctx_shift === p.shift && options.n_parallel === p.parallelSequences,
    contextIdentity: valid(declared) && info?.n_ctx === declared && info.n_ctx_train === declared &&
      valid(info.n_batch) && valid(info.n_ubatch),
  };
}

// A grant accounts for the largest possible output. Keep an open request
// open in llama.cpp so generation ends at EOS or the real context boundary.
export function outputPlan(request, context, budget) {
  if (!valid(context)) throw new RangeError('Invalid model context');
  const values = [request.max_completion_tokens, request.max_tokens, request.n_predict].filter(v => v != null);
  if (new Set(values).size > 1) throw new Error('Conflicting generation limits');
  const requested = values[0];
  if (requested !== undefined && requested !== -1 && !valid(requested)) throw new RangeError('Invalid generation limit');
  if (budget != null && !valid(budget)) throw new RangeError('Invalid output budget');
  const limit = budget == null ? context : Math.min(context, budget);
  const open = requested === undefined || requested === -1;
  const units = open ? limit : requested;
  return { limit, units, maxTokens: open && budget == null ? -1 : units };
}
