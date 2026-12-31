// The browser arithmetic image can stay identical while its host changes.
// Verify the generated JavaScript as well as the module, app and worker.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const sha=data=>createHash('sha256').update(data).digest('hex');
const chunks='_app/immutable/chunks';
const scripts=readdirSync(chunks).filter(name=>name.endsWith('.js')).map(name=>join(chunks,name));
export function current(){
  const artifacts=new Set(['index.html','service-worker.js']);
  const root=readFileSync('index.html','utf8');
  const service=readFileSync('service-worker.js','utf8');
  const entries=root.match(/_app\/immutable\/entry\/[\w.-]+\.js/g);
  assert(entries?.length);
  for(const entry of entries)artifacts.add(entry);
  for(const key of ['viewDerivations','Unbound operand dictionary']){
    const found=scripts.filter(name=>readFileSync(name,'utf8').includes(key));
    assert.equal(found.length,1,key);
    artifacts.add(found[0]);
  }
  const dir='_app/immutable/assets';
  const wasm=readdirSync(dir).filter(name=>name.endsWith('.wasm'));
  assert.equal(wasm.length,1);
  artifacts.add(join(dir,wasm[0]));
  return Object.fromEntries([...artifacts].map(path=>{
    if(path.startsWith('_app/'))assert(service.includes(path),path);
    return [path,sha(readFileSync(path))];
  }));
}
if(import.meta.main){
  const [base]=process.argv.slice(2);
  for(const [path,hash] of Object.entries(current())){
    if(base){
      const response=await fetch(new URL(path,base),{cache:'no-store'});
      assert.equal(response.status,200,path);
      assert.equal(sha(new Uint8Array(await response.arrayBuffer())),hash,path);
    }
    console.log(hash,path);
  }
}
