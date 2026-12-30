// Summarize actual measurements. No win threshold, mixing of clocks or
// transfer of microbenchmark timings into a production estimate.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {writeRecord} from '../qualify-flows.mjs';
import {observations} from '../../.agents/skills/prism-host-performance/scripts/observations.mjs';

const [prior,current,linux,wasm,profiles,output]=process.argv.slice(2);
const read=dir=>name=>JSON.parse(readFileSync(join(dir,name+'.json')));
const versions=[prior,current].map(dir=>{
  const load=read(dir),{wasmSha256,weights}=load('browser');
  return {wasmSha256,weights,...observations(load)};
});
assert.equal(versions[0].weights,versions[1].weights);
const modules=versions.map(x=>x.wasmSha256);
assert.notEqual(...modules);
const lines=f=>readFileSync(f,'utf8').trim().split('\n');
const fresh=lines(profiles).map(s=>JSON.parse(s));
assert.deepEqual(fresh.map(run=>run.wasmSha256),[...modules,...modules.toReversed()]);
for(const run of fresh){
  assert.equal(run.usage.cached,0);
  assert.equal(run.usage.prefill,versions[0].chromium.prefill.prefill);
  assert.equal(run.usage.generated,versions[0].chromium.prefill.generated);
  assert.equal(run.workers,fresh[0].workers);
  assert(run.elapsedMs>0);
}
function rows(file){
  const values=lines(file).filter(s=>!s.startsWith('{')).map(s=>{
    const [width,gates,projection,iterations,reversed,control,candidate]=s.split(',');
    const numbers=[width,gates,iterations,control,candidate].map(Number);
    for(const x of numbers)assert(Number.isSafeInteger(x)&&x>0);
    for(const x of [projection,reversed])assert(['true','false'].includes(x));
    const [n,g,repeats,beforeNs,afterNs]=numbers;
    return {n,g,repeats,project:projection==='true',reverse:reversed==='true',beforeNs,afterNs};
  });
  assert(values.length);
  for(const group of Object.values(Object.groupBy(values,x=>[x.n,x.g,x.repeats,x.project]))){
    assert.equal(group.filter(x=>x.reverse).length,group.filter(x=>!x.reverse).length);
  }
  return values;
}
const comparison={modules,fresh,linux:rows(linux),wasm:rows(wasm)};
writeRecord(output,comparison);
for(const [name,trials] of Object.entries(comparison).slice(2)){
  for(const [mode,group] of Object.entries(Object.groupBy(trials,x=>x.project?'project':'replay'))){
    const total=key=>group.reduce((t,x)=>t+x[key],0);
    console.log(name,mode,'total ns',total('beforeNs'),total('afterNs'));
  }
}
for(const id of modules)console.log(id,fresh.filter(r=>r.wasmSha256===id).map(r=>r.elapsedMs));
