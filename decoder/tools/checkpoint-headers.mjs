// Use the exact GGUF reader installed by pages/overlay.sh.
import {open} from 'node:fs/promises';
import {join,resolve,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {homedir} from 'node:os';
import assert from 'node:assert/strict';
import {product} from '../src/prism/qwen.mjs';

export async function checkpointHeaders(build,lease) {
  const readHeader=typeof build==='function'?build:
    (await import(pathToFileURL(resolve(build,'check-gguf.mjs')))).readHeader;
  const dir = join(process.env.XDG_DATA_HOME || join(homedir(),'.local/share'), product.id,product.root.replace(':','-'));
  const headers = [];
  for (const [i,shard] of product.shards.entries()) {
    if(lease){
      // Let the GGUF parser grow its view without re-fetching prefixes
      // or borrowing adjacent tensor bytes to round up a header.
      const size=lease.headers?.[i]??shard.bytes;
      const verified=lease.headers&&lease.header(i,0,size);
      const slice=(start,end)=>({arrayBuffer:()=>verified?
        (start===0&&end===size?verified:verified.slice(start,end)):lease.header(i,start,end)});
      const header=await readHeader({size,slice});
      if(verified)assert.equal(header.dataStart,size);
      headers.push({header,size:shard.bytes});
      continue;
    }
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
  return headers;
}
