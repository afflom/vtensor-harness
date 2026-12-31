import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {lower as previous} from '../origin/site.mjs';
import reference from '../../prism/origin/browser.json' with {type:'json'};
import {identity} from '../../src/prism/intent.mjs';

export async function lower(){
  const {compiled,...binding}=await previous();
  assert.deepEqual(binding,reference.binding);
  const relation=readFileSync('src/prism/row-idle.mjs','utf8');
  let reader=compiled['weight-reader'];
  function rewrite(key,text){
    assert.equal(reader.split(key).length,2,key);
    reader=reader.replace(key,()=>text);
  }
  rewrite('function wave(){',relation.replace('export function','function')+'\nfunction wave(){');
  rewrite('operands: job.operands, tokens: ready.order.size', 'operands: job.operands, positions: usage?.prompt, tokens: ready.order.size');
  rewrite('chainHead(ready,prior,successorOf)','chainHead(ready,disclosedRow(ready,prior,coordinate),successorOf)');
  compiled['weight-reader']=reader;
  return {compiled,...binding,modules:{...binding.modules,'weight-reader':identity(reader)},idle:identity(relation)};
}
if(import.meta.main){
  const dir=resolve(process.argv[2]);
  const {compiled,...record}=await lower();
  for(const root of ['overlay','.build/ui/apps/chat']){
    const path=join(dir,'examples/main',root,'src/lib/wllama/weight-reader.mjs');
    assert.equal(identity(readFileSync(path,'utf8')),reference.binding.modules['weight-reader']);
    writeFileSync(path,compiled['weight-reader']);
  }
  writeFileSync(join(dir,'idle.json'),JSON.stringify(record));
}
