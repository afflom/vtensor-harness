// Lower the same dependency law at the empty causal cut. No fabricated
// token, live position, activation or owner. A failed lease is not empty.
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {lower as previous} from '../chain/site.mjs';
import reference from '../../prism/chain/browser.json' with {type:'json'};
import {identity} from '../../src/prism/intent.mjs';

export async function lower(){
  const {compiled,...binding}=await previous();
  assert.deepEqual(binding,reference.binding);
  let reader=compiled['weight-reader'];
  function rewrite(key,text){
    assert.equal(reader.split(key).length,2,key);
    reader=reader.replace(key,()=>text);
  }
  rewrite('!prior?.frontier||anchor.key===prior.frontier',
    '(prior&&(!prior.frontier||anchor.key===prior.frontier))');
  rewrite('const source=prior.tokens;\n  const target=anchor.request.prompt;',
    'const source=prior?prior.tokens:[];\n  const target=anchor.request.prompt;');
  rewrite('!source.length||!Array.isArray(target)','(prior&&!source.length)||!Array.isArray(target)');
  rewrite('anchor.owner!==prior.owner||anchor.job.operands.head.key!==prior.operands.head.key',
    '(prior&&(anchor.owner!==prior.owner||anchor.job.operands.head.key!==prior.operands.head.key))');
  rewrite('chainHead(ready,prior,successorOf)','tainted ? ready.first() : chainHead(ready,prior,successorOf)');
  // The client already awaits admission. Schedule the first closed set at
  // the same microtask boundary used for each subsequent handoff.
  rewrite('if (!current && !ready.order.size && !waiting.order.size) return dispatch(entry);',
    'if (!current && !ready.order.size && !waiting.order.size) queueMicrotask(next);');
  compiled['weight-reader']=reader;
  return {compiled,...binding,modules:{...binding.modules,'weight-reader':identity(reader)},origin:identity(reader)};
}
if(import.meta.main){
  const dir=resolve(process.argv[2]);
  const {compiled,...record}=await lower();
  for(const root of ['overlay','.build/ui/apps/chat']){
    const path=join(dir,'examples/main',root,'src/lib/wllama/weight-reader.mjs');
    assert.equal(identity(readFileSync(path,'utf8')),reference.binding.modules['weight-reader']);
    writeFileSync(path,compiled['weight-reader']);
  }
  writeFileSync(join(dir,'origin.json'),JSON.stringify(record));
}
