import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {lower} from './lower.mjs';
import {intake} from './intake.mjs';
import {lower as finite} from '../scaled/lower.mjs';
import {coordinates} from '../interleave/lower.mjs';

// Compile the very same generated support, independent of the full linker.
// Compare to ordinary integer products without using the activation sums
// in the oracle. Exercise every valid signed coefficient and byte.
export async function verify(){
  const {kernel,fold,proof}=lower();
  const {groups,width,grid,code,domains}=proof;
  const {args:{activation:[lo,hi],lanes,factor}}=finite().proof;
  const count=lanes*groups;
  const work=mkdtempSync(join(tmpdir(),'prism-grid-'));
  try{
    const extracts=Array.from({length:coordinates().sums},(_,i)=>'i32x4_extract_lane::<'+i+'>(total)');
    writeFileSync(join(work,'probe.rs'),`
      use core::arch::wasm32::*;
      #[no_mangle] pub unsafe fn probe(p:*const u8,origin:i32,factor:i16)->i32 {
        let mut total=i32x4_splat(0);
        let mut translation=0i32;
        let sums=core::slice::from_raw_parts(p.add(${count*2}) as *const i16,${count/width});
        for g in 0..${groups}{
          let q=p.add(g*${lanes});
          let a=v128_load(q.cast());
          let b=v128_load(q.add(${width}).cast());
          let l=q.add(${count});
          let h=l.add(${width});
          let load=|x:*const u8|v128_load(x.cast());
          ${kernel}
        }
        let value=${extracts.join('+')};
        ${fold.lines.join('\n')}
        ${fold.outputs[0]}
      }`);
    execFileSync('rustc',['--target','wasm32-unknown-unknown','-O','--edition','2021','--crate-type','cdylib',
      '-Ctarget-feature=+simd128,+relaxed-simd','probe.rs'],{cwd:work});
    const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync(join(work,'probe.wasm')));
    const base=e.memory.buffer.byteLength;
    e.memory.grow(1);
    const q=new Uint8Array(e.memory.buffer,base,count);
    const x=new Int8Array(e.memory.buffer,base+count,count);
    const sums=new Int16Array(e.memory.buffer,base+2*count,count/width);
    const raw=readFileSync('prism/products/grid.bin').subarray(0,proof.magnitudeBytes);
    let checks=0;
    for(const [i,{origin,step}] of domains.entries()){
      const values=Array.from(new Set(i?raw.subarray(grid*code):raw.subarray(0,grid*code)));
      const signed=values.flatMap(w=>[w,-w]);
      for(const w of signed)for(let input=lo;input<=hi;input++){
        q.fill((w+origin)/step);x.fill(input);sums.fill(input*width);
        assert.equal(e.probe(base,origin,factor),Number(BigInt(w)*BigInt(input)*BigInt(count)*BigInt(factor)));
        checks++;
      }
      for(let lane=0;lane<count;lane++){
        x.fill(0);sums.fill(0);
        for(let j=0;j<count;j++)q[j]=(signed[j%signed.length]+origin)/step;
        x[lane]=lane%2?hi:lo;
        sums[Math.floor(lane/width)]=x[lane];
        assert.equal(e.probe(base,origin,factor),x[lane]*signed[lane%signed.length]*factor);
        checks++;
      }
    }
    // Check the prequantized admission function with every summary
    // separately invalidated. Empty producers may leave stale sums.
    const src=`#include <stdbool.h>
#include <stdint.h>
#include <stddef.h>
typedef struct { float d; int8_t qs[${count}]; int16_t bsums[${count/width}]; } block_q8_K;
${intake()}
int main(void){
  block_q8_K x={0};
  for(size_t i=0;i<sizeof(x.bsums)/sizeof(*x.bsums);i++)x.bsums[i]=INT16_MIN;
  if(!prism_summary_valid(&x))return 1;
  x.qs[0]=1;
  if(prism_summary_valid(&x))return 2;
  x.d=1;
  for(size_t i=0;i<sizeof(x.qs);i++)x.qs[i]=INT8_MIN;
  for(size_t i=0;i<sizeof(x.bsums)/sizeof(*x.bsums);i++)x.bsums[i]=INT8_MIN*${width};
  if(!prism_summary_valid(&x))return 3;
  for(size_t i=0;i<sizeof(x.bsums)/sizeof(*x.bsums);i++){
    x.bsums[i]++;
    if(prism_summary_valid(&x))return 4;
    x.bsums[i]--;
  }
  // Same physical address and scale, new codes. A summary from a
  // previous valid block remains admissible precisely when the grouped
  // functional is unchanged, even if the individual positions change.
  x.qs[0]++;
  x.bsums[0]++;
  if(!prism_summary_valid(&x))return 5;
  x.qs[0]--;
  x.qs[1]++;
  if(!prism_summary_valid(&x))return 6;
  x.qs[1]--;
  x.qs[${width}]++;
  if(prism_summary_valid(&x))return 7;
  x.bsums[0]--;
  x.bsums[1]++;
  if(!prism_summary_valid(&x))return 8;
  return 0;
}`;
    execFileSync('cc',['-std=c11','-O2','-x','c','-','-o','intake'],{cwd:work,input:src});
    execFileSync(join(work,'intake'));
    return checks;
  }finally{rmSync(work,{recursive:true,force:true});}
}
if(import.meta.main)console.log(await verify());
