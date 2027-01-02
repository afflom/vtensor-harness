// Exhaust the scalar ABI in wasm32. The reducing loop is inside WASM,
// so no floating-point input crosses a JavaScript NaN conversion.
import {execFileSync} from 'node:child_process';
import {copyFileSync,readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {lower} from './lower.mjs';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';

const test=String.raw`
mod control;
mod candidate;
#[no_mangle]
pub fn compare(start:u32,end:u32)->u64 {
    let mut checked=0;
    for bits in start..=end {
        let value=f32::from_bits(bits);
        let a=control::exponential(value).map(f32::to_bits);
        let b=candidate::exponential(value).map(f32::to_bits);
        if a!=b {break;}
        checked+=1;
    }
    checked
}
`;

export function evidence(){
  const original=readFileSync('prism/products/ops.rs','utf8');
  const {output,proof}=lower(original);
  const bits=Float32Array.BYTES_PER_ELEMENT*8;
  return {bits,fixture:identity({control:identity(original),candidate:identity(output),test,proof})};
}

export async function instance(){
  const dir=mkdtempSync(join(tmpdir(),'prism-words-'));
  try{
    const original=readFileSync('prism/products/ops.rs','utf8');
    const {output}=lower(original);
    copyFileSync('prism/products/exponential.rs',join(dir,'exponential.rs'));
    writeFileSync(join(dir,'control.rs'),original);
    writeFileSync(join(dir,'candidate.rs'),output);
    writeFileSync(join(dir,'compare.rs'),test);
    execFileSync('rustc',['--edition','2021','--target','wasm32-unknown-unknown','--crate-type','cdylib',
      '-Ctarget-feature=+simd128','-O','-Adead_code','compare.rs'],{cwd:dir});
    const {instance}=await WebAssembly.instantiate(readFileSync(join(dir,'compare.wasm')));
    const compare=(start,end)=>{
      const checked=instance.exports.compare(start,end);
      assert.equal(checked,BigInt(end-start+1),'Mismatch at input '+(BigInt(start)+checked).toString(16));
      return Number(checked);
    };
    return {compare,fixture:evidence().fixture};
  }finally{rmSync(dir,{recursive:true,force:true});}
}
if(import.meta.main){
  const {compare,fixture}=await instance();
  const bits=Float32Array.BYTES_PER_ELEMENT*8;
  console.log(JSON.stringify({bits,fixture,checked:compare(0,2**bits-1)},null,2));
}
