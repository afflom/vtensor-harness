// Run against the pinned upstream splitter during each Pages build.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { buildSyntheticGguf } from '../src/packer/gguf-uorc-packer.mjs';
import { prepareWeights } from './shards.mjs';

const gguf = await import(pathToFileURL(process.argv[2]));
const original = buildSyntheticGguf({ tensors: Array.from({ length: 12 }, (_, i) => ({
  name: 'blk.' + i + '.weight', shape: [256], ggmlTypeId: 0, data: new Uint8Array(1024).fill(i)
})) });
Object.assign(gguf.GGUF_SPLIT_CONFIG, { maxFileSize: 8192, shardSize: 6144 });
const shards = await gguf.splitBigGguf(new Blob([original]));
const model = {
  files: shards.map(file => ({ size: file.size, metadata: { originalURL: file.name } })),
  open: async () => shards
};
assert.deepEqual(await prepareWeights(model, gguf), shards);
Object.assign(gguf.GGUF_SPLIT_CONFIG, { maxFileSize: 4096, shardSize: 2048 });
const [merged] = await prepareWeights(model, gguf);
assert.deepEqual(new Uint8Array(await merged.arrayBuffer()), original);
const adjusted = await gguf.splitBigGguf(merged);
assert.ok(adjusted.length > shards.length && adjusted.every(file => file.size < 4096));
await assert.rejects(prepareWeights({ ...model, open: async () => [...shards].reverse() }, gguf), /shards/);
