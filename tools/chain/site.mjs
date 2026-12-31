import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {lower as previous} from '../prefix/site.mjs';
import reference from '../../prism/prefix/browser.json' with {type:'json'};
import {identity} from '../../src/prism/intent.mjs';

export async function lower(){
  const {compiled,...binding}=await previous();
  assert.deepEqual(binding,reference.binding);
  const relation=readFileSync('src/prism/row-chain.mjs','utf8');
  let reader=compiled['weight-reader'];
  function rewrite(key,text){
    assert.equal(reader.split(key).length,2,key);
    reader=reader.replace(key,()=>text);
  }
  rewrite('function wave(){',relation.replace('export function','function')+'\nfunction wave(){');
  rewrite('successorOf(ready,prior)','chainHead(ready,prior,successorOf)');
  compiled['weight-reader']=reader;
  return {compiled,...binding,modules:{...binding.modules,'weight-reader':identity(reader)},chain:identity(relation)};
}
if(import.meta.main){
  const dir=resolve(process.argv[2]);
  const {compiled,...record}=await lower();
  for(const root of ['overlay','.build/ui/apps/chat']){
    const path=join(dir,'examples/main',root,'src/lib/wllama/weight-reader.mjs');
    assert.equal(identity(readFileSync(path,'utf8')),reference.binding.modules['weight-reader']);
    writeFileSync(path,compiled['weight-reader']);
  }
  writeFileSync(join(dir,'chain.json'),JSON.stringify(record));
}
