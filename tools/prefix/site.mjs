import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {lower as previous} from '../access/site.mjs';
import reference from '../../prism/access/browser.json' with {type:'json'};
import {identity} from '../../src/prism/intent.mjs';

export async function lower(){
  const {compiled,...binding}=await previous();
  assert.deepEqual(binding,reference.binding);
  const relation=readFileSync('src/prism/row-successor.mjs','utf8');
  let reader=compiled['weight-reader'];
  function rewrite(key,text){
    assert.equal(reader.split(key).length,2,key);
    reader=reader.replace(key,()=>text);
  }
  rewrite('function wave(){',relation.replace('export function','function')+'\nfunction wave(){');
  rewrite('ready.first(prior?.frontier)','successorOf(ready,prior)');
  rewrite('frontier: usage?.generated === 1 ?', 'tokens: ready.order.size || waiting.order.size ? request.prompt : void 0, frontier: usage?.generated === 1 ?');
  compiled['weight-reader']=reader;
  return {compiled,...binding,modules:{...binding.modules,'weight-reader':identity(reader)},successor:identity(relation)};
}
if(import.meta.main){
  const dir=resolve(process.argv[2]);
  const {compiled,...record}=await lower();
  for(const root of ['overlay','.build/ui/apps/chat']){
    const path=join(dir,'examples/main',root,'src/lib/wllama/weight-reader.mjs');
    assert.equal(identity(readFileSync(path,'utf8')),reference.binding.modules['weight-reader']);
    writeFileSync(path,compiled['weight-reader']);
  }
  writeFileSync(join(dir,'prefix.json'),JSON.stringify(record));
}
