// Preserve each observation, including regressions. Execution time excludes
// activation. Nested synchronization times must not be added to operator time.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import control from '../../prism/subwords/result.json' with {type:'json'};
import candidate from '../../prism/continuous/result.json' with {type:'json'};
import {validate} from '../readiness/verify.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {verify} from './verify.mjs';
import model from '../../prism/harness-model.json' with {type:'json'};

const parents={control,candidate};
const phases=['isolated','overlap'];
const read=path=>JSON.parse(readFileSync(path));
const runs=Object.keys(parents).flatMap(first=>[first,...Object.keys(parents).filter(k=>k!==first)].map(side=>({first,side})));
export function compare(samples){
  assert.equal(samples.length,runs.length);
  const summaries=[];
  for(const [i,sample] of samples.entries()){
    const {first,side}=runs[i];
    const {build,teams}=parents[side];
    assert.equal(sample.modelKappa,build.modelKappa);
    assert.equal(sample.runtime,build.runtime);
    assert.equal(sample.weights,build.weights);
    assert.equal(sample.maximum,teams.maximum);
    assert.equal(sample.maximum,control.teams.maximum);
    const {verifyMs,activateMs}=sample.startup;
    assert([verifyMs,activateMs].every(ms=>Number.isFinite(ms)&&ms>0));
    validate(sample,model.facets.desiredState.execution.context.parallelSequences);
    for(const phase of phases){
      const expected=control.teams[phase];
      assert.equal(sample[phase].length,expected.length);
      for(const [j,row] of sample[phase].entries()){
        const {input,output,graphs,work,timings,elapsedMs}=row;
        assert.equal(input,expected[j].input);
        assert.equal(output,expected[j].output);
        assert.equal(graphs,expected[j].graphs);
        assert.equal(graphs,work.length);
        assert.equal(timings.cache_n,0);
        for(const key of ['prompt_n','predicted_n'])assert.equal(timings[key],expected[j].timings[key]);
        const {prompt_n, predicted_n,prompt_ms,predicted_ms}=timings;
        assert([elapsedMs,prompt_ms,predicted_ms].every(t=>Number.isFinite(t)&&t>0));
        summaries.push({first,side,verifyMs,activateMs,phase,prompt_n,predicted_n,prompt_ms,predicted_ms,elapsedMs});
      }
    }
  }
  return summaries;
}

export async function paired(samples){
  const summary=compare(samples);
  const steps=[];
  const add=(id,data,...requires)=>{
    steps.push({id,payloadKappa:identity(data),requires});
    return id;
  };
  const controls=add('admitted-runtime',await verify('prism/continuous'));
  const harness=add('unchanged-inputs',['compare.mjs','paired.sh'].map(f=>
    identity(readFileSync('tools/continuous/'+f,'utf8'))),controls);
  let previous=harness;
  for(const [i,{side,first}] of runs.entries())previous=add(first+'-first-'+side,samples[i],previous);
  add('balanced-delivery',summary,previous);
  return {action:'create',initialCredits:candidate.build.credits,steps};
}
if(import.meta.main){
  const [dir]=process.argv.slice(2);
  const path='prism/continuous/paired.json';
  if(dir){
    const samples=runs.map(({first,side})=>read(join(dir,first+'-'+side+'.json')));
    const receipt=await issue(await paired(samples));
    writeRecord(path,{samples,receipt});
  }
  const {samples,receipt}=read(path);
  console.log(check(await paired(samples),receipt));
  console.table(compare(samples));
}
