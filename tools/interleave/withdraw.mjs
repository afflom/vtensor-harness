// Execute the established cancellation test on the measured arithmetic
// artifact before the site is promoted. Record which module was withdrawn.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const prior=new URL('../pins/withdraw.mjs',import.meta.url);
registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==prior.href)return result;
  let source=Buffer.from(result.source).toString();
  for(const [a,b] of [
    ["import {deployed} from '../equations/verify.mjs';",
     "import {createHash} from 'node:crypto';const image=()=>readFileSync(build+'/esm/wasm/wllama.wasm');"],
    ['artifact:deployed()', 'artifact:image()'],
    ['const receipt={worker:shape,', "const receipt={wasmSha256:createHash('sha256').update(image()).digest('hex'),worker:shape,"]
  ]){
    assert.equal(source.split(a).length,2);
    source=source.replace(a,()=>b);
  }
  return {...result,source};
}});
await import(prior);
