// Independent replay of the checkpoint's PLE address calculation for a
// complete, uncached text sequence. No weights need to be materialized.
import assert from 'node:assert/strict';
import {declaredArchitecture, dimension, embeddingWidth} from '../src/prism/context.mjs';
import {checkpointHeaders} from './checkpoint-headers.mjs';

function record({raw}) {
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const start = 8 + Number(view.getBigUint64(0, true));
  return new DataView(raw.buffer, raw.byteOffset + start, raw.byteLength - start);
}

export async function embeddingEvidence(build, ids) {
  const headers = await checkpointHeaders(build);
  const {header} = headers[0];
  const architecture = declaredArchitecture(header);
  const prefix = architecture + '.ple.';
  function rows(name) {
    const tensors = headers.flatMap(h => h.header.tensors.filter(t => t.name === name));
    assert.equal(tensors.length, 1);
    const shape = record(tensors[0]);
    assert.equal(shape.getUint32(0, true), 2);
    return Number(shape.getBigUint64(4 + 8, true));
  }
  function array(name, count) {
    const items = header.kvs.filter(t => t.key === prefix + name);
    assert.equal(items.length, 1);
    const data = record(items[0]);
    const ARRAY = 9, UINT64 = 10;
    assert.equal(data.getUint32(0, true), ARRAY);
    assert.equal(data.getUint32(4, true), UINT64);
    assert.equal(data.getBigUint64(8, true), BigInt(count));
    assert.equal(data.byteLength, 16 + 8 * count);
    return Array.from({length:count}, (_, i) => data.getBigUint64(16 + i * 8, true));
  }
  const vocabulary = rows('token_embd.weight');
  const capacity = rows('per_layer_token_embd.weight');
  const orders = dimension(header, prefix + 'ngram_size');
  const heads = dimension(header, prefix + 'heads_per_ngram');
  const width = embeddingWidth(header, architecture);
  const eos = dimension(header, prefix + 'eos_token_id');
  const weights = array('layer_multipliers', orders);
  const offsets = array('head_offsets', width);
  const sizes = array('head_vocab_sizes', width);
  const seen = new Set();
  const term = (id, index) => BigInt.asUintN(64, BigInt(id) * weights[index]);
  for (const [i, id] of ids.entries()) {
    assert.ok(Number.isInteger(id) && id >= 0 && id < vocabulary);
    let hash = term(id, 0), cut = false;
    for (let back = 1; back < orders; ++back) {
      cut ||= i < back || ids[i - back] === eos;
      hash ^= term(cut ? eos : ids[i - back], back);
      for (let h = (back - 1) * heads; h < back * heads; ++h) {
        const row = offsets[h] + hash % sizes[h];
        assert.ok(row < capacity);
        seen.add(row);
      }
    }
  }
  const lookups = ids.length * width;
  return {vocabulary, distinctTokens:new Set(ids).size, capacity, orders, heads,
    lookups, distinctRows:seen.size, repeatedRows:lookups - seen.size};
}
