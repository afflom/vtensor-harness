// Exercise the very same support lowering in isolation. Compare every
// output byte with the unsigned grid and a scalar, position-based oracle.
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {lower} from './lower.mjs';

export async function verify(){
  const {body,outputs,proof}=lower();
  const {code,grid,lanes,byte,plane}=proof;
  const words=plane*byte/grid;
  const table=readFileSync(new URL('../../prism/products/grid.bin',import.meta.url));
  const directory=mkdtempSync(join(tmpdir(),'prism-plane-'));
  try{
    const api=['indexed','explicit'].map((name,i)=>`
      #[no_mangle]
      pub unsafe fn ${name}(input:u64,plane:u32,high:u8,out:*mut [v128;${outputs.length}]){
        const HIGH:bool=${Boolean(i)};
        let codes=input.to_le_bytes();
        let signs=plane.to_le_bytes();
        ${body}
        out.write([${outputs.join(',')}]);
      }`);
    writeFileSync(join(directory,'plane.rs'),`
      const TABLES:&[u8;${table.length}]=&[${table.join(',')}];
      mod probe {
        use core::arch::wasm32::*;
        const MASK_BITS:usize=${grid};
        const ENTRIES_PER_BANK:usize=${code};
        ${api.join('\n')}
      }`);
    execFileSync('rustc',['--target','wasm32-unknown-unknown','-O','--edition','2021','--crate-type','cdylib',
      '-Ctarget-feature=+simd128','plane.rs'],{cwd:directory});
    const {instance:{exports:e}}=await WebAssembly.instantiate(readFileSync(join(directory,'plane.wasm')));
    const offset=e.memory.buffer.byteLength;
    e.memory.grow(1);
    const actual=new Int8Array(e.memory.buffer,offset,lanes*outputs.length);
    const values=new Uint8Array(words),masks=new Uint8Array(plane);
    const input=new DataView(values.buffer),mask=new DataView(masks.buffer);
    let checked=0;
    for(let c=0;c<code;c++){
      for(let i=0;i<words;i++)values[i]=c+i;
      for(let m=0;m<2**byte;m++){
        for(let i=0;i<plane;i++)masks[i]=m-i;
        const bits=c^m;
        for(const [fn,high] of [[e.indexed,bits],[e.explicit,bits],[e.explicit,~bits]]){
          fn(input.getBigUint64(0,true),mask.getUint32(0,true),high,offset);
          for(let j=0;j<actual.length;j++){
            const word=Math.floor(j/grid);
            const bank=fn===e.indexed?0:1+((high>>>word)&1);
            const magnitude=table[(bank*code+values[word])*grid+j%grid];
            const negative=masks[Math.floor(j/byte)]&(1<<(j%byte));
            assert.equal(actual[j],negative?-magnitude:magnitude);
            checked++;
          }
        }
      }
    }
    return checked;
  }finally{rmSync(directory,{recursive:true,force:true});}
}
if(import.meta.main)console.log(await verify());
