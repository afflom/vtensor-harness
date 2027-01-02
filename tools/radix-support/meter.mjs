// Private count-only build. One atomic update per field per chunk.
// The production ABI and both timed modules have no observer.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {replace} from '../ready/lower.mjs';
import {program} from './lower.mjs';
import {identity} from '../../src/prism/intent.mjs';

const measures={
  directProducts:'rhs.len()',
  cellProducts:'rhs.len()',
  chunks:'1',
  visited:'active.count_ones()',
  nonzero:'cells.iter().filter(|v| **v != 0).count()'
};
export const names=Object.keys(measures);
const sha=s=>createHash('sha256').update(s).digest('hex');
export function instrument(text,record){
  const {proof}=program();
  const {result,...binding}=record;
  assert.deepEqual(binding,proof);
  assert.equal(sha(text),result);
  const count=names.map((k,i)=>'OBSERVED['+i+'].fetch_add(('+measures[k]+') as u64, core::sync::atomic::Ordering::Relaxed);');
  const direct='if rhs.len() <= CELLS {';
  const merge='while active != 0 {';
  const code=replace(replace(text,direct,direct+'\n            '+count[0]),
    merge,[...count.slice(1),merge].join('\n            '))+
    '\nstatic OBSERVED: [core::sync::atomic::AtomicU64; '+names.length+'] = [const {core::sync::atomic::AtomicU64::new(0)}; '+names.length+'];'+
    '\n#[no_mangle]\npub extern "C" fn prism_observed(i:usize) -> f64 { OBSERVED[i].load(core::sync::atomic::Ordering::Relaxed) as f64 }\n';
  return {code,proof:{input:result,output:sha(code),support:proof.key,names}};
}
export function charge(sample,reference,layout){
  assert.deepEqual(Object.keys(sample).sort(),[...names].sort());
  for(const v of Object.values(sample))assert(Number.isSafeInteger(v)&&v>=0);
  const {chunks,visited,cellProducts,directProducts,nonzero}=sample;
  const capacity=chunks*layout.cells;
  assert.equal(directProducts,reference.directProducts);
  assert.equal(cellProducts,reference.cellProducts);
  assert.equal(nonzero,reference.nonzeroCells);
  assert.equal(capacity,reference.originalMergeTerms);
  assert(chunks>0&&chunks<=visited&&nonzero<=visited&&visited<=capacity);
  assert(chunks*(layout.cells+1)<=cellProducts&&cellProducts<=chunks*layout.terms);
  return {...sample,original:capacity,omitted:capacity-visited,visitedZeros:visited-nonzero};
}
if(import.meta.main){
  const work=process.argv[2],root=join(work,'wasm');
  const file=join(root,'activations/src/radix.rs');
  assert(lstatSync(file).isFile());
  const {code,proof}=instrument(readFileSync(file,'utf8'),JSON.parse(readFileSync(join(work,'results/program.json'))));
  const recipe=readFileSync(join(root,'build/CMakeFiles/wllama.dir/link.txt'),'utf8');
  const link=replace(recipe,'-sEXPORTED_FUNCTIONS=','-sEXPORTED_FUNCTIONS=_prism_observed,');
  writeFileSync(join(root,'build/observed.link'),link,{flag:'wx'});
  writeFileSync(file,code);
  console.log(JSON.stringify({...proof,recipe:identity(link)},null,2));
}
