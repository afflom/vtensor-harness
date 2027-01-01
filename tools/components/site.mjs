// Keep the admitted component when the worker owns an exact row or a
// strict predecessor. An unrelated row imposes no edge on the next component.
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {lower as previous} from '../idle/site.mjs';
import reference from '../../prism/idle/browser.json' with {type:'json'};
import {identity} from '../../src/prism/intent.mjs';

export async function lower(){
  const {compiled,...binding}=await previous();
  assert.deepEqual(binding,reference.binding);
  let reader=compiled['weight-reader'];
  function rewrite(key,text){
    assert.equal(reader.split(key).length,2,key);
    reader=reader.replace(key,()=>text);
  }
  // Preserve the evidence found while selecting a successor. In the
  // absence of that edge, the minimum valid predecessor is defined by
  // the submitted requests themselves. No token or lease is synthesized.
  rewrite('function successorOf(wave,prior){','function successorOf(wave,prior,extendsLive){');
  rewrite('if(i===source.length)return wave.first(entry.key);',
    'if(i===source.length){extendsLive();return wave.first(entry.key);}');
  rewrite('const anchor=successor(wave,prior);',`let joined=false;
  const anchor=successor(wave,prior,()=>{joined=true;});`);
  rewrite('const source=prior?prior.tokens:[];',`const source=joined?prior.tokens:[];`);
  rewrite('!Array.isArray(source)||(prior&&!source.length)||','!Array.isArray(source)||');
  // Even disconnected paths must not reorder across principals or
  // templates. Tainted, unknown and exact prior rows still take precedence.
  compiled['weight-reader']=reader;
  return {compiled,...binding,modules:{...binding.modules,'weight-reader':identity(reader)},components:identity(reader)};
}
if(import.meta.main){
  const dir=resolve(process.argv[2]);
  const {compiled,...record}=await lower();
  for(const root of ['overlay','.build/ui/apps/chat']){
    const path=join(dir,'examples/main',root,'src/lib/wllama/weight-reader.mjs');
    assert.equal(identity(readFileSync(path,'utf8')),reference.binding.modules['weight-reader']);
    writeFileSync(path,compiled['weight-reader']);
  }
  writeFileSync(join(dir,'components.json'),JSON.stringify(record));
}
