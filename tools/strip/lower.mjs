// Specialize only the finite group axis. Keep the strip's column domain
// open and the weight preparation outside it. No new numerical primitive.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {lower as domain} from '../scaled/lower.mjs';

const original=()=>readFileSync(new URL('../packed-simd.rs',import.meta.url),'utf8');
export function lower(input=original()){
  const {proof}=domain(input);
  const {groups,lanes,application,dependencies}=proof;
  assert.deepEqual(dependencies,{0:[0,1],1:[2]});
  assert.deepEqual(application.shape,[1,2]);
  const order=Array.from({length:groups},(_,i)=>i);
  let source=input;
  function emit(pattern,apply){
    assert.equal([...source.matchAll(pattern)].length,1,'Ambiguous SIMD binding');
    source=source.replace(pattern,apply);
  }
  emit(/const _: \(\) = \{/g,x=>x+'\n    assert!(SUMS == '+groups+' && COEFFICIENTS == '+lanes+');');
  emit(/groups: \[(\(v128, v128, v128\)); SUMS\]/g,(_,type)=>
    'groups: ('+order.map(()=>type).join(', ')+',)');
  emit(/let groups = core::array::from_fn\((\|g\| \{[\s\S]+?\n        \})\);/g,(_,producer)=>
    'let groups = ('+order.map(i=>producer.replace('|g| ','').replace('block.group(g)','block.group('+i+')')).join(',\n        ')+',);');
  emit(/for \(&\(a, b, factor\), x\) in self.groups.iter\(\).zip\((input.as_chunks::<COEFFICIENTS>\(\).0)\) \{([\s\S]+?)\n        \}/g,(_,chunks,body)=>
    'let inputs = '+chunks+';\n        '+order.map(i=>
      '{\n            let (a, b, factor) = self.groups.'+i+';\n            let x = &inputs['+i+'];'+body+'\n        }').join('\n        '));
  return {source,proof:{graph:proof.key,grid:proof.grid,order,lanes,dependencies,input:identity(input),output:identity(source)}};
}
if(import.meta.main){
  const path=join(process.argv[2],'simd.rs');
  const {source,proof}=lower(readFileSync(path,'utf8'));
  writeFileSync(path,source);
  console.log(JSON.stringify(proof,null,2));
}
