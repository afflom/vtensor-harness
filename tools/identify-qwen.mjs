// Release preparation. Pin the original shard bytes before any browser splitting.
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { measure } from '../src/prism/weights.mjs';
import { address } from '../src/prism/admission.mjs';

const [source, dir] = process.argv.slice(2);
const entries = JSON.parse(readFileSync(source)).shards;
const shards = [];
for (const { url, bytes, sha256 } of entries) {
  const sha = createHash('sha256');
  const file = createReadStream(join(dir, basename(new URL(url).pathname)));
  async function* blocks() {
    for await (const block of file) { sha.update(block); yield block; }
  }
  const result = await measure(blocks(), bytes);
  if (sha.digest('hex') !== sha256) throw Error('Mismatch with publisher digest for ' + url);
  shards.push({ url, sha256, ...result });
}
const root = address(shards.map(({bytes,kappa}) => ({bytes,kappa})));
console.log(JSON.stringify({ root, shards }, null, 2));
