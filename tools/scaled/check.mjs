import {mkdtempSync,readFileSync,writeFileSync,copyFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {lower} from './lower.mjs';
export async function moduleBytes(){
  const dir=mkdtempSync(join(tmpdir(),'scaled-'));
  try{
    for(const file of ['consequence.rs','grid.bin','packed.rs','rows.rs'])copyFileSync('prism/products/'+file,join(dir,file));
    const [fields]=readFileSync("prism/products/disclosed.rs","utf8").match(/^fn fields<[^]*?^}/m);
    writeFileSync(join(dir,"fields.rs"),fields);
    copyFileSync('tools/packed-simd.rs',join(dir,'original.rs'));
    writeFileSync(join(dir,'scaled.rs'),lower().source);
    copyFileSync('tools/scaled/check.rs',join(dir,'check.rs'));
    execFileSync('rustc',['--edition','2021','-O','--target','wasm32-unknown-unknown','--crate-type','cdylib','-Ctarget-feature=+simd128','check.rs'],{cwd:dir});
    return readFileSync(join(dir,'check.wasm'));
  } finally {rmSync(dir,{recursive:true,force:true});}
}
if(import.meta.main){
  const {instance}=await WebAssembly.instantiate(await moduleBytes());
  const {verify,original_bytes,scaled_bytes}=instance.exports;
  console.log(JSON.stringify({cases:verify(),originalBytes:original_bytes(),scaledBytes:scaled_bytes()}));
}
