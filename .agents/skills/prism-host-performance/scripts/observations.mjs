// Only numeric measurements and declared partition names leave a public
// release. Wait time is nested inside work. Never sum the two clocks.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

function number(n){
  assert(Number.isFinite(n)&&n>=0);
  return n;
}
export function observations(read){
  const browser=read('browser');
  const {teams,cold,build}=read('result');
  assert.equal(browser.weights,build.weights);
  const {validation}=read('emission');
  assert.equal(validation.modelKappa,build.modelKappa);
  assert(validation.complete&&validation.semanticValid&&!validation.contradictions.length);
  const {operators,waits}=validation.prismModel.facets.desiredState.execution.schedule.partition;
  const fields=[...operators,...waits];
  assert.equal(fields.length,new Set(fields).size);
  const summarize=({work,graphs,timings,elapsedMs,activity})=>{
    assert.equal(graphs,work.length);
    for(const entry of work)assert.deepEqual(Object.keys(entry).sort(),[...fields].sort());
    const total=keys=>Object.fromEntries(keys.map(k=>[k,work.reduce((a,row)=>a+number(row[k]),0)]));
    return {elapsedMs:number(elapsedMs),prompt:number(timings.prompt_n),generated:number(timings.predicted_n),
      readBytes:number(activity.readBytes),operatorNs:total(operators),nestedWaitNs:total(waits)};
  };
  return {linux:{cold:cold.runs.map(({elapsedMs,work})=>({elapsedMs:number(elapsedMs),
    prefill:number(work.prefill),generated:number(work.generated)})),
    isolated:teams.isolated.map(summarize),overlap:teams.overlap.map(summarize)},
    chromium:Object.fromEntries(Object.entries(browser.runs).map(([name,{elapsedMs,usage,sourceBytes}])=>
      [name,{elapsedMs:number(elapsedMs),sourceBytes:number(sourceBytes),prefill:number(usage.prefill),generated:number(usage.generated)}]))};
}
if(import.meta.main){
  for(const path of process.argv.slice(2)){
    const read=file=>JSON.parse(readFileSync(join(path,file+'.json')));
    console.log(JSON.stringify({path,...observations(read)}));
  }
}
