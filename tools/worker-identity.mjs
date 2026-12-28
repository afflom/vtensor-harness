// Link the worker inside the Vite chunk to the module actually measured
// by the release probe, without executing either file.
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const hash=x=>createHash('sha256').update(x).digest('hex');
export function publishedWorker(){
  const dir='_app/immutable/chunks';
  const found=[];
  for(const file of readdirSync(dir)) {
    if(!file.endsWith('.js'))continue;
    const text=readFileSync(join(dir,file),'utf8');
    for(const match of text.matchAll(/`(var PrismFrame=(?:[^\\`]|\\[\s\S])*)`/g)){
      const worker=match[1].replace(/\\([\s\S])|\$\{/g,(_,escaped)=>{
        assert.ok(['\\','`','$'].includes(escaped),'Unexpected worker escape or interpolation');
        return escaped;
      });
      assert.match(worker,/getHeapU8, dest, route, ranks\)/);
      found.push(hash(worker));
    }
  }
  assert.equal(found.length,1);
  return found[0];
}
export function verifyModule(path,modelKappa) {
  const module=readFileSync(join(path,'esm/index.js'),'utf8');
  const worker=JSON.parse(module.match(/^var LLAMA_CPP_WORKER_CODE = (.+);$/m)[1]);
  const digest=publishedWorker();
  assert.equal(hash(worker),digest);
  return {modelKappa,moduleSha256:hash(module),workerSha256:digest};
}
if(import.meta.main)console.log(JSON.stringify(verifyModule(process.argv[2],
  JSON.parse(readFileSync('prism/harness-model.json')).modelKappa),null,2));
