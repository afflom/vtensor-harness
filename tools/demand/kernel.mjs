// Extract the call closure of the vRAM operation from the signed host.
// Binaryen must resolve every call without memory, globals or host imports.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {writeRecord} from '../qualify-flows.mjs';

export const name='uor_mixed_read_step';
export function derive(){
  const wasm=readFileSync('dist/harness.wasm');
  const wat=execFileSync('wasm-dis',['dist/harness.wasm','-o','-'],{encoding:'utf8'});
  const exported=wat.split('\n').filter(l=>l.startsWith(' (export "'+name+'" '));
  assert.equal(exported.length,1);
  const [,entry]=/\(func (\$\w+)\)/.exec(exported[0]);
  const funcs=new Map([...wat.matchAll(/^ \(func (\$\w+)\b[^]*?^ \)$/gm)].map(([s,k])=>[k,s]));
  const needed=new Set([entry]);
  for(const id of needed){
    const body=funcs.get(id);
    assert(body,'unresolved read dependency');
    for(const [,key] of body.matchAll(/\(call (\$\w+)\b/g))needed.add(key);
  }
  const module=['(module',...exported,...[...needed].map(k=>funcs.get(k)),')'].join('\n');
  const tmp=mkdtempSync(join(tmpdir(),'prism-read-'));
  let bytes;
  try{
    const path=join(tmp,'closure.wat');
    writeFileSync(path,module);
    bytes=execFileSync('wasm-as',[path,'-o','-']);
  }finally{rmSync(tmp,{recursive:true});}
  const output=new WebAssembly.Module(bytes);
  assert.deepEqual(WebAssembly.Module.imports(output),[]);
  assert.deepEqual(WebAssembly.Module.exports(output),[{name,kind:'function'}]);
  return {host:kappa(wasm),program:kappa(bytes),name,wasm:bytes.toString('base64')};
}
if(import.meta.main)writeRecord(process.argv[2],derive());
