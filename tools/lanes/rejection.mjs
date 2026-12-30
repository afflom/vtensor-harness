// The browser ABI traps when a row is rejected. Compare the caller's
// memory immediately after the trap, including the completed earlier rows.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const [dir,...widths]=process.argv.slice(2);
const providers=['control','source'].map(id=>new WebAssembly.Module(readFileSync(join(dir,id+'.wasm'))));
function reject(module,n,gates,project,row,lane,overflowUpdate){
  const {memory,prism_delta,prism_delta_words}=new WebAssembly.Instance(module).exports;
  const word=Float32Array.BYTES_PER_ELEMENT;
  let cursor=memory.buffer.byteLength;
  function take(count){
    const ptr=cursor;
    cursor+=count*word;
    return ptr;
  }
  const state=take(n*n),scratch=take(prism_delta_words(n)),k=take(n),v=take(n),g=take(gates),q=take(n),out=take(n);
  while(memory.buffer.byteLength<cursor)memory.grow(1);
  const view=(ptr,len)=>new Float32Array(memory.buffer,ptr,len);
  view(state,n*n).fill(1);
  view(k,n)[lane]=overflowUpdate?4:1;
  view(v,n).fill(1);
  if(overflowUpdate)view(v,n)[row]=2**127;
  else view(state,n*n)[row*n+lane]=2**127;
  view(g,gates).fill(Math.LN2);
  view(q,n).fill(0.25);
  view(out,n).fill(-1);
  assert.throws(()=>prism_delta(n,state,scratch,k,v,g,gates,0.5,project?q:0,project?out:0),WebAssembly.RuntimeError);
  const stateWords=view(state,n*n);
  assert.equal(stateWords[row*n+lane],Infinity);
  assert(stateWords.subarray((row+1)*n).every(x=>x===1));
  assert(view(out,n).subarray(row).every(x=>x===-1));
  return [new Uint32Array(memory.buffer,state,n*n),new Uint32Array(memory.buffer,out,n)];
}
let rejectedWasm=0;
for(const n of widths.map(Number)){
  assert(Number.isSafeInteger(n)&&n>0);
  const where=new Set([0,Math.floor(n/2),n-1]);
  for(const gates of new Set([1,n]))for(const project of [true,false])
    for(const row of where)for(const lane of where)for(const update of [true,false]){
      const [actual,expected]=providers.map(m=>reject(m,n,gates,project,row,lane,update));
      assert.deepEqual(actual,expected);
      rejectedWasm++;
    }
}
assert(rejectedWasm>0);
console.log(JSON.stringify({rejectedWasm}));
