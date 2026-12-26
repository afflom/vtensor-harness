// Build the on-demand expert catalog from the same stream as each shard κ.
// Run from the repository root with the pinned browser GGUF reader.
import { getDefaultHighWaterMark } from 'node:stream';
import { open } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createBLAKE3 } from 'hash-wasm';
import model from '../prism/qwen.json' with {type:'json'};
import graph from '../prism/harness-model.json' with {type:'json'};
import { address } from '../src/prism/admission.mjs';

const [dir, ggufModule] = process.argv.slice(2);
const { readHeader } = await import(pathToFileURL(resolve(ggufModule)));
const role = new RegExp(graph.facets.desiredState.execution.paging.tensors.expert);
const catalog = { root: model.root, shards: [] };
for (const shard of model.shards) {
  const file = await open(resolve(dir, basename(new URL(shard.url).pathname)), 'r');
  try {
    const size = (await file.stat()).size;
    if (size !== shard.bytes) throw Error('Invalid shard length');
    const header = await readHeader({ size, slice(start, end) {
      return {async arrayBuffer() {
        const data = new Uint8Array(end - start);
        for (let i = 0; i < data.length;) {
          const {bytesRead} = await file.read(data, i, data.length - i, start + i);
          if (!bytesRead) throw Error('Incomplete GGUF header');
          i += bytesRead;
        }
        return data.buffer;
      }};
    }});
    const order = header.tensors.slice().sort((a,b)=>a.offset-b.offset);
    const entries = [];
    const whole = await createBLAKE3(), fixed = await createBLAKE3(), leaf = await createBLAKE3();
    let at = 0;
    const buffer = new Uint8Array(getDefaultHighWaterMark(false));
    async function until(end, hash) {
      if (!Number.isSafeInteger(end) || end < at || end > size) throw Error('Invalid tensor boundary');
      while (at < end) {
        const {bytesRead} = await file.read(buffer, 0, Math.min(buffer.length,end-at), at);
        if (!bytesRead) throw Error('Incomplete tensor');
        const piece = buffer.subarray(0,bytesRead);
        hash.update(piece);
        whole.update(piece);
        at += bytesRead;
      }
    }
    for (const [i,t] of order.entries()) {
      if (!role.test(t.name)) continue;
      const start = header.dataStart + t.offset;
      const end = order[i+1] ? header.dataStart + order[i+1].offset : size;
      const descriptor = new DataView(t.raw.buffer,t.raw.byteOffset,t.raw.byteLength);
      const word = BigUint64Array.BYTES_PER_ELEMENT;
      const atRank = word + Number(descriptor.getBigUint64(0,true));
      const rank = descriptor.getUint32(atRank,true);
      const lanes = Number(descriptor.getBigUint64(atRank+Uint32Array.BYTES_PER_ELEMENT+word*(rank-1),true));
      if (lanes !== model.geometry.expert_count) throw Error('Expert count differs from release');
      const stride = (end-start)/lanes;
      if (!Number.isSafeInteger(stride) || stride < 1) throw Error('Invalid expert stride');
      await until(start, fixed);
      const leaves = [];
      for (let k = 0; k < lanes; ++k) {
        await until(at + stride, leaf.init());
        leaves.push(leaf.digest('binary'));
      }
      entries.push({name:t.name,start,stride,leaves:Buffer.concat(leaves).toString('base64')});
    }
    await until(size,fixed);
    if ('blake3:' + whole.digest() !== shard.kappa) throw Error('Unverified shard');
    catalog.shards.push({fixed:'blake3:' + fixed.digest(), entries});
  } finally { await file.close(); }
}
console.error(address(catalog));
console.log(JSON.stringify(catalog, null, 2));
