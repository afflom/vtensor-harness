// Instrument a separate build after the clock comparison. Count the
// reduction support without exporting activations or model coordinates.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {replace} from '../ready/lower.mjs';
import {program} from './lower.mjs';
import {identity} from '../../src/prism/intent.mjs';

export const names=['directProducts','cellProducts','groups','activeGroups','nonzeroCells'];
const sha=s=>createHash('sha256').update(s).digest('hex');
export function instrument(text,record){
  const {guard,proof}=program();
  const {result,...binding}=record;
  assert.deepEqual(binding,proof);
  assert.equal(sha(text),result);
  const add=(id,value)=>{
    const i=names.indexOf(id);
    assert(i>=0);
    return 'OBSERVED['+i+'].fetch_add(('+value+') as u64, core::sync::atomic::Ordering::Relaxed);';
  };
  const direct='if rhs.len() <= CELLS {';
  const cells='let mut cells = [0i64; CELLS];';
  const code=replace(replace(replace(text,direct,direct+'\n            '+add('directProducts','rhs.len()')),
    cells,cells+'\n            '+add('cellProducts','rhs.len()')),
    guard,[add('groups','1'),guard,add('activeGroups','1'),
      add('nonzeroCells','group.iter().filter(|v| **v != 0).count()')].join('\n                '))+
    '\nstatic OBSERVED: [core::sync::atomic::AtomicU64; '+names.length+'] = [const {core::sync::atomic::AtomicU64::new(0)}; '+names.length+'];'+
    '\n#[no_mangle]\npub extern "C" fn prism_observed(i:usize) -> f64 { OBSERVED[i].load(core::sync::atomic::Ordering::Relaxed) as f64 }\n';
  return {code,proof:{input:result,output:sha(code),support:proof.key,names}};
}
export function summarize(sample,layout){
  const {ratio,cells}=layout;
  assert.deepEqual(Object.keys(sample).sort(),[...names].sort());
  for(const x of Object.values(sample))assert(Number.isSafeInteger(x)&&x>=0);
  const {directProducts,cellProducts,groups,activeGroups,nonzeroCells}=sample;
  assert(groups>0&&activeGroups<=groups&&activeGroups<=nonzeroCells);
  assert.equal(groups%(cells/ratio),0);
  assert(nonzeroCells<=activeGroups*ratio&&nonzeroCells<=cellProducts);
  assert(cellProducts>=groups/(cells/ratio)*(cells+1)&&cellProducts<=groups/(cells/ratio)*layout.terms);
  return {products:directProducts+cellProducts,directProducts,cellProducts,groups,activeGroups,
    nonzeroCells,originalMergeTerms:groups*ratio,retainedMergeTerms:activeGroups*ratio,
    avoidedMergeTerms:(groups-activeGroups)*ratio,zeroTermsInActiveGroups:activeGroups*ratio-nonzeroCells};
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
