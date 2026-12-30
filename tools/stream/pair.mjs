// Isolated comparison using the released browser ABI. No timing from
// these test modules is attributed to Chromium or a full-model request.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
const [dir,abi,...sizes]=process.argv.slice(2);
const rust=readFileSync(abi,'utf8');
const code=['prism_delta_words','prism_delta'].map(name=>{
  const found=rust.match(new RegExp('#\\[no_mangle\\]\\npub (?:unsafe )?extern "C" fn '+name+'\\([\\s\\S]*?\\n\\}\\n','g'));
  assert.equal(found?.length,1);
  return found[0];
}).join('\n');
function build(variant){
  const file=join(dir,variant+'.rs');
  const artifact=join(dir,variant+'.wasm');
  writeFileSync(file,'#[path="'+variant+'/ops.rs"] mod ops;\n'+code);
  execFileSync('rustc',['--edition','2021','--target','wasm32-unknown-unknown','--crate-type','cdylib',
    '-Ctarget-feature=+simd128','-O','-Awarnings',file,'-o',artifact]);
  return new WebAssembly.Module(readFileSync(artifact));
}
function trial(module,n,gates,project,count) {
  const {memory,prism_delta,prism_delta_words}=new WebAssembly.Instance(module).exports;
  const word=Float32Array.BYTES_PER_ELEMENT;
  let cursor=memory.buffer.byteLength;
  const take=length=>{const start=cursor;cursor+=word*length;return start;};
  const state=take(n*n),scratch=take(prism_delta_words(n)),key=take(n),v=take(n),g=take(gates);
  const q=take(n),out=take(n);
  while(memory.buffer.byteLength<cursor)memory.grow(1);
  for(const [ptr,len] of [[state,n*n],[key,n],[v,n],[q,n],[g,gates]]){
    const view=new Float32Array(memory.buffer,ptr,len);
    for(let i=0;i<len;i++)view[i]=Math.sin(i)/n;
  }
  const t=process.hrtime.bigint();
  for(let i=0;i<count;i++)prism_delta(n,state,scratch,key,v,g,gates,0.5,project?q:0,project?out:0);
  return {elapsed:Number(process.hrtime.bigint()-t),row:new Uint32Array(memory.buffer,state,n*n),
    scores:new Uint32Array(memory.buffer,out,n)};
}
assert(sizes.length);
const modules=['control','source'].map(build);
for(const n of sizes.map(Number)){
  assert(Number.isSafeInteger(n)&&n>0);
  for(const gates of new Set([1,n]))for(const projection of [true,false]){
    for(const reversed of [false,true,true,false]){
      const pair=(reversed?modules.toReversed():modules).map(module=>trial(module,n,gates,projection,n));
      const [base,test]=reversed?pair.reverse():pair;
      assert.deepEqual(base.row,test.row);
      assert.deepEqual(base.scores,test.scores);
      console.log([n,gates,projection,n,reversed,base.elapsed,test.elapsed].join(','));
    }
  }
}
