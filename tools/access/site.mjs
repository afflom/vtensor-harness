import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {lower as previous} from '../successors/site.mjs';
import reference from '../../prism/successors/browser.json' with {type:'json'};

export async function lower(){
  const {compiled,...binding}=await previous();
  assert.deepEqual(binding,reference.binding);
  let reader=compiled['weight-reader'];
  function replace(pattern,replacement){
    assert.equal(reader.split(pattern).length,2,String(pattern));
    reader=reader.replace(pattern,()=>replacement);
  }
  // Expose the bound already computed and debited by the grant compiler.
  // No duplicate interpretation of per-client limits or sampler settings.
  replace('return { input, operands, admit: () => admit(input, context, units,',
          'return { input, operands, units, admit: () => admit(input, context, units,');
  const law=readFileSync('src/prism/row-access.mjs','utf8');
  replace(/function wave\(\) \{[\s\S]*?(?=  let ready = wave\(\), waiting = wave\(\))/,
    law.replace('export function rowAccess()', 'function wave()'));
  compiled['weight-reader']=reader;
  return {compiled,...binding,modules:{...binding.modules,'weight-reader':identity(reader)},access:identity(law)};
}
if(import.meta.main){
  const dir=resolve(process.argv[2]);
  const {compiled,...record}=await lower();
  for(const root of ['overlay','.build/ui/apps/chat']){
    const path=join(dir,'examples/main',root,'src/lib/wllama/weight-reader.mjs');
    assert.equal(identity(readFileSync(path,'utf8')),reference.binding.modules['weight-reader']);
    writeFileSync(path,compiled['weight-reader']);
  }
  writeFileSync(join(dir,'access.json'),JSON.stringify(record));
}
