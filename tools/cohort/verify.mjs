import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as prior} from '../activation/verify.mjs';
import {verify as delivery} from '../continuity/verify.mjs';
import {validate as validateTeam} from '../readiness/verify.mjs';

const parent='prism/activation';
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const source=name=>identity(readFileSync('tools/cohort/'+name+'.mjs','utf8'));
const positive=n=>Number.isSafeInteger(n)&&n>0;
export function validate(sample,build){
  for(const key of ['modelKappa','weights','executableSha256'])assert.equal(sample[key],build[key]);
  const {root,parallel,joined,independent,elapsedMs}=sample;
  assert.equal(root.cached,0);
  assert(positive(root.fresh));
  assert(parallel>1&&parallel===joined.length&&joined.length===independent.length);
  assert.equal(new Set(joined.map(row=>row.input)).size,parallel);
  assert.equal(new Set(joined.map(row=>row.score)).size,parallel);
  assert(Number.isFinite(elapsedMs)&&elapsedMs>0);
  for(const [i,row] of joined.entries()){
    const cold=independent[i];
    assert.equal(cold.cached,0);
    assert.equal(row.cached,root.fresh);
    assert(positive(row.fresh)&&row.fresh+row.cached===cold.fresh);
    for(const key of ['input','score','visible']){
      assert.equal(typeof row[key],'string');
      assert(row[key].length>0);
      assert.equal(row[key],cold[key]);
    }
    assert(elapsedMs>=row.ms&&row.ms>0&&cold.ms>0);
  }
  return joined.reduce((n,r)=>n+r.cached,0);
}
export async function plan(dir){
  const {validation}=read(dir,'emission');
  const {build,teams}=read(dir,'result');
  const previous=read(parent,'emission').validation.prismModel;
  assert(validation.complete&&validation.semanticValid&&!validation.contradictions.length);
  assert.equal(validation.modelKappa,build.modelKappa);
  const {modelKappa,...spec}=structuredClone(previous);
  const {runtime,execution}=spec.facets.desiredState;
  assert.notEqual(build.patchKappa,runtime.patchKappa);
  runtime.patchKappa=build.patchKappa;
  execution.schedule.previousProvider=runtime.native.providerSha256;
  assert.equal(identity(spec),build.modelKappa);
  assert.deepEqual(validation.prismModel,{...spec,modelKappa:build.modelKappa});
  assert.deepEqual(read(dir,'contractions').checks,read(parent,'contractions').checks);
  const sample=read(dir,'branches');
  const avoided=validate(sample,build);
  const steps=[];
  function step(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  }
  const lineage=step('parent',await prior(parent));
  const implementation=step('prepared-state',[build,delivery(dir),source('prepare'),source('check'),
    validateTeam(teams,execution.context.parallelSequences)],lineage);
  const predecessor=step('verified-terminal-cut',sample.root,implementation);
  const claims=sample.joined.map((row,i)=>{
    const live=step('consumer-'+i,row,predecessor);
    const control=step('independent-'+i,sample.independent[i],implementation);
    return step('score-equality-'+i,[row.input,row.score],live,control);
  });
  step('concurrent-delivery',[sample,avoided,source('trial'),source('verify')],...claims);
  return {action:'create',initialCredits:build.credits,steps};
}
export async function verify(dir){
  return check(await plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='issue')writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir)));
  console.log(await verify(dir));
}
