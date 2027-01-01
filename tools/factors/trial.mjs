// Reuse the paired release trial with only the arithmetic artifact varied.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
const prior=new URL('../attest/trial.mjs',import.meta.url);
registerHooks({load(url,ctx,next){
  const result=next(url,ctx);
  if(url!==prior.href)return result;
  let s=Buffer.from(result.source).toString();
  function replace(a,b){
    assert.equal(s.split(a).length,2,a);
    s=s.replace(a,()=>b);
  }
  replace('const [control,candidate]=process.argv.slice(2).map(s=>resolve(s));',`
    import {readFileSync} from 'node:fs';
    import {createHash} from 'node:crypto';
    const [build,control]=process.argv.slice(2).map(s=>resolve(s));
    const candidate=resolve(build,'esm/wasm/wllama.wasm');
    const digest=data=>createHash('sha256').update(data).digest('hex');`);
  replace('const artifact=deployed();','assert.equal(digest(readFileSync(control)),release.wasmSha256);');
  replace('assert.deepEqual(worker(control),release.worker);','assert.deepEqual(worker(build),release.worker);');
  replace('assert.notEqual(worker(candidate).workerSha256,release.worker.workerSha256);',
    'assert.notEqual(digest(readFileSync(candidate)),release.wasmSha256);');
  replace('for(const build of [candidate,control,control,candidate]){',
    'for(const file of [candidate,control,control,candidate]){const artifact=readFileSync(file);');
  replace('module:worker(build).moduleSha256','module:digest(artifact)');
  return {...result,source:s};
}});
await import(prior);
