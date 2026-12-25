import { writeModelLayout } from '../src/packer/model-layout.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packGgufToUorc, buildSyntheticGguf } from '../src/packer/gguf-uorc-packer.mjs';
import { canonicalJson } from '../src/prism/runtime.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const [inputArg, outDirArg] = process.argv.slice(2);

if (!inputArg) throw new Error('Supply a local GGUF path or --synthetic');
const synthetic = inputArg === '--synthetic';
const outDir = path.resolve(outDirArg || path.join(__dirname, '..', 'dist', synthetic ? 'packed-sample' : 'packed-model'));
if (!synthetic && fs.existsSync(outDir) && fs.readdirSync(outDir).length) {
  throw new Error('Choose an empty output directory for the packed model');
}
fs.mkdirSync(outDir, { recursive: true });

let ggufBytes;
let modelId;
if (!synthetic) {
  const fullIn = path.resolve(inputArg);
  if (fs.statSync(fullIn).size >= 2 ** 31) {
    throw new Error('The in-memory packer reads files under 2 GiB. Use npm start -- --model FILE for large GGUFs.');
  }
  ggufBytes = fs.readFileSync(fullIn);
  modelId = path.basename(fullIn, path.extname(fullIn));
} else {
  // Build a deterministic 2-layer MoE Q8_0 GGUF v3 fixture
  const makeQ8 = (rows, cols, seed) => {
    const bytes = new Uint8Array((cols / 32) * 34 * rows);
    for (let i = 0; i < bytes.byteLength; i += 1) bytes[i] = (i * 31 + seed) & 0xff;
    return bytes;
  };
  ggufBytes = buildSyntheticGguf({
    tensors: [
      { name: 'blk.0.attn_qkv.weight', shape: [64, 128], ggmlTypeId: 8, data: makeQ8(128, 64, 1) },
      { name: 'blk.0.ffn_gate_inp.weight', shape: [64, 8], ggmlTypeId: 8, data: makeQ8(8, 64, 2) },
      { name: 'blk.0.experts.0.up.weight', shape: [64, 128], ggmlTypeId: 8, data: makeQ8(128, 64, 3) },
      { name: 'blk.0.experts.1.up.weight', shape: [64, 128], ggmlTypeId: 8, data: makeQ8(128, 64, 4) },
      { name: 'blk.1.attn_qkv.weight', shape: [64, 128], ggmlTypeId: 8, data: makeQ8(128, 64, 5) },
      { name: 'blk.1.experts.0.up.weight', shape: [64, 128], ggmlTypeId: 8, data: makeQ8(128, 64, 6) },
    ],
  });
  modelId = 'synthetic-moe-2l-q8';
}

const packed = packGgufToUorc(ggufBytes, { modelId, maxTileBytes: 2 * 1024 * 1024 });

fs.writeFileSync(
  path.join(outDir, 'catalog.json'),
  JSON.stringify(packed.catalogManifest, null, 2) + '\n'
);
fs.writeFileSync(
  path.join(outDir, 'shard-0000.json'),
  JSON.stringify(packed.shardManifest, null, 2) + '\n'
);
for (const bundle of packed.uorcBundles) {
  fs.writeFileSync(
    path.join(outDir, `bundle-${String(bundle.bundleIndex).padStart(4, '0')}.uorc`),
    bundle.archiveBytes
  );
}

if (!synthetic) writeModelLayout(outDir, ggufBytes, packed);

console.log(canonicalJson({
  ok: true,
  modelId,
  outDir,
  catalogKappa: packed.catalogManifest.catalogKappa,
  shardKappa: packed.shardManifest.shardKappa,
  tiles: packed.rawTiles.length,
  uorcBundles: packed.uorcBundles.map((b) => ({ label: b.label, byteLength: b.byteLength })),
}));
