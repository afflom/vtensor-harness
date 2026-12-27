// Use the exact GGUF reader installed by pages/overlay.sh.
import {open} from 'node:fs/promises';
import {join,resolve,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {homedir} from 'node:os';
import assert from 'node:assert/strict';
import {product} from '../src/prism/qwen.mjs';
import {inventory, prediction} from '../src/prism/nextn.mjs';
const {readHeader} = await import(pathToFileURL(resolve(process.argv[2],'check-gguf.mjs')));
const dir = join(process.env.XDG_DATA_HOME || join(homedir(),'.local/share'), product.id,product.root.replace(':','-'));
const headers = [];
for (const shard of product.shards) {
  const file = await open(join(dir,basename(new URL(shard.url).pathname)),'r');
  try {
    const {size} = await file.stat();
    assert.equal(size,shard.bytes);
    const slice = (start,end) => ({async arrayBuffer() {
      const data = new Uint8Array(end-start);
      for (let pos=0; pos<data.length;) {
        const {bytesRead} = await file.read(data,pos,data.length-pos,start+pos);
        assert.ok(bytesRead);
        pos+=bytesRead;
      }
      return data.buffer;
    }});
    headers.push({header:await readHeader({size,slice}),size});
  } finally { await file.close(); }
}
const roles = inventory(headers);
if (!process.argv.includes('--inspect')) assert.deepEqual(roles,prediction.roles);
console.log(JSON.stringify(roles));
