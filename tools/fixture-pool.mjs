import {residency} from '../src/prism/residency.mjs';
import assert from 'node:assert/strict';

// The first words represent the GGML address table. Exercise actual provider
// admissions against the rest of the heap without reserving any tensor slots.
export function fixturePool(capacity,count) {
  const pool=residency(capacity);
  const refsBytes=count*Uint32Array.BYTES_PER_ELEMENT;
  const heap=new Uint8Array(refsBytes+capacity);
  const refs=new Uint32Array(heap.buffer,0,count);
  const live=new Map();
  pool.bind(bytes=>{
    let at=refsBytes;
    for (const [ptr,size] of [...live].sort(([a],[b])=>a-b)) {
      if (ptr-at>=bytes) break;
      at=ptr+size;
    }
    if (at+bytes>heap.length) return 0;
    live.set(at,bytes);
    return at;
  },ptr=>assert.ok(live.delete(ptr)),()=>heap);
  return {pool,heap,refs,view(i,stride) {
    const ptr=refs[i];
    assert.ok([...live].some(([at,len])=>at<=ptr && ptr+stride<=at+len));
    return heap.slice(ptr,ptr+stride);
  }};
}
