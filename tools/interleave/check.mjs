import {mkdtempSync,readFileSync,writeFileSync,copyFileSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {lower} from './lower.mjs';
export async function check(){
  const dir=mkdtempSync(join(tmpdir(),'prism-coordinates-'));
  try{
    const original=readFileSync('prism/products/rows.rs','utf8');
    const {rows,source}=lower(original);
    for(const file of ['consequence.rs','grid.bin'])copyFileSync('prism/products/'+file,join(dir,file));
    for(const [name,value] of Object.entries({rows,original,coordinates:source}))writeFileSync(join(dir,name+'.rs'),value);
    copyFileSync('tools/interleave/check.rs',join(dir,'check.rs'));
    execFileSync('rustc',['--edition','2021','-O','--target','wasm32-unknown-unknown','--crate-type','cdylib','-Ctarget-feature=+simd128','check.rs'],{cwd:dir});
    const {instance}=await WebAssembly.instantiate(readFileSync(join(dir,'check.wasm')));
    return instance.exports.verify();
  } finally {rmSync(dir,{recursive:true,force:true});}
}
if(import.meta.main)console.log(await check());
