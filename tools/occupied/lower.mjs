import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {geometry} from '../../native/subwords/lower.mjs';
import {occupied} from '../../prism/obligations/occupied.mjs';
import {replace} from '../ready/lower.mjs';
import {identity} from '../../src/prism/intent.mjs';
import factors from '../../prism/factors/contractions.json' with {type:'json'};
import words from '../../prism/subwords/numerical.json' with {type:'json'};

export const layout=geometry();
assert.deepEqual(layout,words.browser.layout);
const binding=factors.browser.program;
assert.equal(binding.law,words.browser.reducer);
assert.deepEqual(binding.domain,words.browser.contract);
const sha=s=>createHash('sha256').update(s).digest('hex');

export function program(){
  const {key,lines,active}=occupied(layout);
  const guard=[...lines,'if !'+active+' { continue; }'].join('\n                ');
  return {guard,proof:{key,layout,law:binding.reducer,domain:binding.domain,guard:identity(guard)}};
}

export function lower(source){
  const {guard,proof}=program();
  assert.equal(sha(source),binding.reducer,'Unbound reduction');
  const loop='for (ordinal, cell) in group.iter().enumerate() {';
  const output=replace(source,loop,guard+'\n                '+loop);
  return {output,record:{...proof,result:sha(output)}};
}
if(import.meta.main){
  const root=join(process.argv[2],'activations/src');
  const file=join(root,'radix.rs');
  assert.equal(sha(readFileSync(join(root,'ops.rs'))),binding.program);
  const {output,record}=lower(readFileSync(file,'utf8'));
  writeFileSync(file,output);
  console.log(JSON.stringify(record,null,2));
}
