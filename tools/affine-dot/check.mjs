import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {lower} from './lower.mjs';
import {lower as finite} from '../scaled/lower.mjs';
import {coordinates} from '../interleave/lower.mjs';

export async function verify(){
  const {body,proof:{offset,top,parts}}=lower();
  const {bytes,words}=coordinates();
  const {args:{activation:[lo,hi],lanes,magnitude}}=finite().proof;
  const dir=mkdtempSync(join(tmpdir(),'prism-affine-'));
  try{
    writeFileSync(join(dir,'pair.rs'),`
      use core::arch::wasm32::*;
      #[no_mangle]
      pub unsafe fn probe(p:*mut v128){
        let a=p.read();
        let b=p.add(1).read();
        let l=p.add(2);
        let h=p.add(3);
        let load=|p:*mut v128| p.read();
        ${body}
        p.write(words);
      }`);
    execFileSync('rustc',['--target','wasm32-unknown-unknown','-O','--edition','2021','--crate-type','cdylib',
      '-Ctarget-feature=+simd128,+relaxed-simd','pair.rs'],{cwd:dir});
    const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync(join(dir,'pair.wasm')));
    const base=e.memory.buffer.byteLength;
    e.memory.grow(1);
    const w=new Uint8Array(e.memory.buffer,base,lanes);
    const x=new Int8Array(e.memory.buffer,base+lanes,lanes);
    const y=new Int16Array(e.memory.buffer,base,words);
    assert.equal(parts.length*bytes,lanes);
    let checks=0;
    const expected=new Int32Array(words);
    function check(){
      expected.fill(0);
      for(let i=0;i<lanes;i++){
        assert(w[i]<=top);
        expected[Math.floor(i%bytes/(bytes/words))]+=(w[i]-offset)*x[i];
      }
      e.probe(base);
      for(let i=0;i<words;i++)assert.equal(y[i],expected[i]);
      checks+=words;
    }
    for(let coeff=-magnitude;coeff<=magnitude;coeff++){
      for(let q=lo;q<=hi;q++){
        w.fill(coeff+offset);
        x.fill(q);
        check();
        // Distinct positions, including opposite extremes in one pair.
        for(let j=0;j<lanes;j++){
          w[j]=(coeff+offset+j)%(top+1);
          x[j]=q-j;
        }
        check();
      }
    }
    // Independent coordinate witnesses reject swapped vector halves.
    for(let j=0;j<lanes;j++){
      w.fill(offset);w[j]=top;
      x.fill(0);x[j]=lo;
      check();
    }
    return checks;
  }finally{rmSync(dir,{recursive:true,force:true});}
}
if(import.meta.main)console.log(await verify());
