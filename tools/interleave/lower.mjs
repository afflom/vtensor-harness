// Lower a strided integer reduction onto the adjacent pairs consumed by
// wasm32 dot. Both operands must carry the SAME permutation. A column
// stays in its original accumulator until the unchanged ordered f32 fold.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';

const bits=128; // WebAssembly SIMD128
const lanes=Type=>bits/(8*Type.BYTES_PER_ELEMENT);
export function coordinates(){
  const bytes=lanes(Int8Array),words=lanes(Int16Array),sums=lanes(Int32Array);
  const pair=words/sums;
  const order=Array.from({length:bytes},(_,i)=>Math.floor(i/pair)+(i%pair)*words);
  assert.equal(new Set(order).size,bytes);
  for(const [lane,i] of order.entries()){
    assert(i>=0&&i<bytes);
    assert.equal(i%words,Math.floor(lane/pair));
  }
  return {bits,bytes,words,sums,order};
}
function replace(text,pattern,fn){
  const matches=[...text.matchAll(pattern)];
  assert.equal(matches.length,1,'Ambiguous coordinate relation');
  return text.replace(pattern,fn);
}
export function lower(input){
  const relation=coordinates();
  const {words,bytes,order}=relation;
  // The arithmetic source owns the reduction domain. Refuse drift before
  // emitting either side. Rust also checks the types and dimensions.
  assert(input.includes('pub const SUMS: usize = u8::BITS as usize;'));
  assert(input.includes('pub const LANES: usize = GROUP * SUMS;'));
  let rows=replace(input,/let source = \*group;\s*\*group = core::array::from_fn\(\|i\| source\[i \/ 2 \+ \(i % 2\) \* SUMS\]\);/g,
    ()=>'crate::coordinates::weight(group);');
  rows=replace(rows,/let x = i8x16\(\s*((?:b\[\d+\],\s*)+)\);/g,(_,list)=>{
    assert.deepEqual([...list.matchAll(/b\[(\d+)\]/g)].map(m=>Number(m[1])),order);
    return 'let x = crate::coordinates::activation(b);';
  });
  const emit=(type,n,ids,left,right)=>type+'x'+n+'_shuffle::<'+ids.join(', ')+'>('+left+', '+right+')';
  const halves=[order.slice(0,words),order.slice(words)];
  // Exact-sized, initialized integer arrays and v128 have identical bits.
  // No widening reads, alignment assumptions, aliasing or heap scratch.
  const source=`use core::arch::wasm32::*;
use core::mem::transmute;
const _: () = {
    use crate::rows::{SUMS,LANES};
    assert!(SUMS == ${words} && LANES.is_multiple_of(${bytes}));
    // Each lane combines exactly LANES / SUMS signed products.
    let bound = (LANES / SUMS) as i64 * (i16::MIN as i64) * (i8::MIN as i64);
    assert!(bound <= i32::MAX as i64);
};
#[inline(always)]
pub fn weight(group: &mut [i16; ${bytes}]) {
    // SAFETY: fixed-size, all bit patterns valid, by value in both directions.
    let [a,b]: [v128; 2] = unsafe { transmute(*group) };
    let packed = [${halves.map(ids=>emit('i16',words,ids,'a','b')).join(',\n                  ')}];
    *group = unsafe { transmute(packed) };
}
#[inline(always)]
pub fn activation(block: &[i8; ${bytes}]) -> v128 {
    // SAFETY: same complete SIMD word, by value.
    let a: v128 = unsafe { transmute(*block) };
    ${emit('i8',bytes,order,'a','a')}
}
`;
  return {rows,source,proof:{relation,input:identity(input),output:identity(rows),adapter:identity(source)}};
}
export function emit(dir){
  const path=join(dir,'rows.rs'),root=join(dir,'lib.rs');
  const input=readFileSync(path,'utf8');
  assert.equal(input,readFileSync(new URL('../../prism/products/rows.rs',import.meta.url),'utf8'));
  const {rows,source,proof}=lower(input);
  const entry=readFileSync(root,'utf8');
  assert(!entry.includes('mod coordinates;'));
  writeFileSync(join(dir,'coordinates.rs'),source,{flag:'wx'});
  writeFileSync(path,rows);
  writeFileSync(root,entry+'\nmod coordinates;\n');
  return proof;
}
if(import.meta.main)console.log(JSON.stringify(emit(process.argv[2]),null,2));
