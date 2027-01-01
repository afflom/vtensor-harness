import assert from 'node:assert/strict';
import catalog from '../../prism/experts.json' with {type:'json'};
import release from '../../prism/qwen.json' with {type:'json'};

// The row-only instance never constructs a GGML graph. Supply the same
// extent as prism_offer(maximum projection stride * selected experts).
// There is no allocator, other caller or thread in these isolated instances.
export const extent=Math.max(...catalog.shards.flatMap(s=>s.entries.map(e=>e.stride)))*release.geometry.expert_used_count;
export function grant(memory,entries){
  const word=BigUint64Array.BYTES_PER_ELEMENT;
  const views=entries.filter(l=>l.startsWith('prism_lookup_')).map(line=>{
    const matches=[...line.matchAll(/i32\.const (\d+) i32\.load i32\.const (\d+) i32\.load local\.tee \d+ i32\.sub i32\.const (\d+) i32\.shr_s /g)];
    assert.equal(matches.length,1,'Unrecognized graph span');
    const [,end,start,shift]=matches[0].map(Number);
    assert.equal(2**shift,word);
    assert.equal(end-start,Uint32Array.BYTES_PER_ELEMENT);
    return start;
  });
  assert.deepEqual(entries.filter(l=>l.startsWith('prism_lookup_')).map(l=>l.split(' ')[0]),
    entries.filter(l=>l.startsWith('prism_compact_')).map(l=>l.split(' ')[0].replace('compact','lookup')));
  assert.equal(new Set(views).size,1,'Inconsistent dictionary ownership');
  const bytes=extent;
  assert(Number.isSafeInteger(bytes)&&bytes>0&&bytes%word===0);
  const base=memory.buffer.byteLength;
  const page=new WebAssembly.Memory({initial:1}).buffer.byteLength;
  const span=new Uint32Array(memory.buffer,views[0],2);
  assert(span.every(v=>v===0),'Graph already owns storage');
  assert(base+bytes<=new Uint32Array([-1])[0]);
  assert.equal(memory.grow(Math.ceil(bytes/page))*page,base);
  new Uint32Array(memory.buffer,views[0],2).set([base,base+bytes]);
  return bytes;
}
