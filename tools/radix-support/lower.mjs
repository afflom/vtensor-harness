// Specialize the domain of the original merge. Preserve both original
// assignments verbatim apart from naming their destination coordinate.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {replace} from '../ready/lower.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {image} from '../../prism/obligations/radix-support.mjs';
import {layout} from '../occupied/lower.mjs';
import factors from '../../prism/factors/contractions.json' with {type:'json'};

const binding=factors.browser.program;
const sha=b=>createHash('sha256').update(b).digest('hex');
export function program(){
  const {key,type,put,take}=image(layout);
  const [index,bin,ordinal,tail]=take.outputs;
  const declare='let mut active: '+type+' = 0;';
  const mark=[...put.lines,'active = '+put.outputs[0]+';'];
  const advance=[...take.lines,'let bin = &mut bins['+bin+'];','let cell = &cells['+index+'];',
    'let ordinal = '+ordinal+';','active = '+tail+';'];
  const proof={key,layout,law:binding.reducer,domain:binding.domain,
    traversal:identity({declare,mark,advance}),type};
  return {declare,mark,advance,proof};
}
export function lower(source){
  const {declare,mark,advance,proof}=program();
  assert.equal(sha(source),proof.law,'Unbound product domain');
  const [producer]=source.match(/cells\[e \/ STEP\] \+= [^;]+;/g)??[];
  const [merge]=source.match(/for \(bin, group\) in bins\.iter_mut\(\)\.zip\(cells\.as_chunks::<RATIO>\(\)\.0\) \{\s+for \(ordinal, cell\) in group\.iter\(\)\.enumerate\(\) \{\s+[^;]+;\s+\}\s+\}/g)??[];
  assert(producer&&merge);
  const [consume]=merge.match(/\*bin \+= [^;]+;/g);
  const init='let mut cells = [0i64; CELLS];';
  let output=replace(source,init,init+'\n            '+declare);
  const coordinate=producer.match(/cells\[([^\]]+)\]/)[1];
  const assignment=replace(producer,coordinate,'coordinate');
  output=replace(output,producer,['let coordinate = '+coordinate+';',assignment,...mark].join('\n                '));
  output=replace(output,merge,'while active != 0 {\n                '+
    [...advance,consume].join('\n                ')+'\n            }');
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
