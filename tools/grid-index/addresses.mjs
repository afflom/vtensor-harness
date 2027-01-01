import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {addressBody,layout} from './lower.mjs';

// Use the same generated index expressions as the browser. Verify slot
// identities directly. A table with coincident contents cannot mask an
// addressing error. Each code and orientation byte occurs in every lane
// against both bank bits, including varying neighbouring bits.
export async function checkAddresses(){
  const {words,grid,code,byte}=layout();
  const dir=mkdtempSync(join(tmpdir(),'grid-index-'));
  try{
    const functions=[false,true].map(explicit=>`
      #[no_mangle]
      pub unsafe fn ${explicit?'explicit':'indexed'}(bytes:u64,sign:u32,high:u8,output:*mut [usize;${words}]){
          let codes=&bytes.to_le_bytes();
          let signs=sign.to_le_bytes();
          output.write({${addressBody(explicit)}});
      }`);
    writeFileSync(join(dir,'rank.rs'),'use core::arch::wasm32::*;\n'+functions.join('\n'));
    execFileSync('rustc',['--target','wasm32-unknown-unknown','-O','--edition','2021','--crate-type','cdylib',
      '-Ctarget-feature=+simd128','-Aunused-variables','rank.rs'],{cwd:dir});
    const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync(join(dir,'rank.wasm')));
    const output=e.memory.buffer.byteLength;
    e.memory.grow(1);
    const indices=new Uint32Array(e.memory.buffer,output,words);
    const values=new Uint8Array(words),masks=new Uint8Array(words*grid/byte);
    const input=new DataView(values.buffer),mask=new DataView(masks.buffer);
    const columns=Array.from({length:words},(_,i)=>i);
    let cases=0;
    for(let c=0;c<code;c++){
      for(const i of columns)values[i]=c+i;
      const word=input.getBigUint64(0,true);
      for(let m=0;m<code;m++){
        for(let i=0;i<masks.length;i++)masks[i]=m-i;
        const signs=mask.getUint32(0,true);
        const plane=c^m;
        for(const [fn,upper] of [[e.indexed,plane],[e.explicit,plane],[e.explicit,~plane]]){
          fn(word,signs,upper,output);
          for(const i of columns){
            const bank=fn===e.indexed?0:1+((upper>>>i)&1);
            const sign=(signs>>>(grid*i))&((1<<grid)-1);
            assert.equal(indices[i],((bank*code+values[i])<<grid)+sign);
            cases++;
          }
        }
      }
    }
    return cases;
  }finally{rmSync(dir,{recursive:true,force:true});}
}
if(import.meta.main)console.log(await checkAddresses());
