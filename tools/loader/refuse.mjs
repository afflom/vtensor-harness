// Corrupt the worker-bound buffer after the page has resolved and issued
// its address. Demand rejection by the unmodified numerical worker.
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {verifyModule} from '../worker-identity.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import parent from '../../prism/extent-team/lifecycle.json' with {type:'json'};
const probe=new URL('../probe-browser.mjs?refusal',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const result=next(path,ctx);
  if(path!==probe.href)return result;
  const s=Buffer.from(result.source).toString();
  const marker='await w.loadModel(weights, { ...options, readWeight: reader.send });';
  assert.equal(s.split(marker).length,2);
  return {...result,source:s.replace(marker,`
    let injected;
    const send=Object.assign(async(...args)=>{
      const frame=await reader.send(...args);
      if(!injected){
        const bytes=new Uint8Array(frame.buffer);
        injected={bytes:bytes.length,hits:reader.stats().addressHits};
        bytes[bytes.length-1]^=1;
      }
      return frame;
    },reader.send);
    try{await w.loadModel(weights,{...options,readWeight:send});}
    catch(error){return {injected,refused:true,diagnostic:String(error)};}
    await w.exit();
    throw Error('Modified transfer was accepted');
  `)};
}});
const {probeBrowser}=await import(probe).finally(()=>hook.deregister());
const build=resolve(process.argv[2]);
const worker=verifyModule(build,parent.worker.modelKappa);
assert.deepEqual(worker,parent.worker);
const artifact=readFileSync(join(build,'esm/wasm/wllama.wasm'));
const reader=identity(readFileSync(join(build,'examples/main/overlay/src/lib/wllama/weight-reader.mjs'),'utf8'));
const {output}=await probeBrowser({build,artifact});
assert.equal(output.injected.hits,1);
assert(output.refused&&output.injected.bytes>0);
assert.match(output.diagnostic,/Weight frame address mismatch/);
writeRecord(process.argv[3],{reader,worker,...output.injected,reason:'Weight frame address mismatch'});
