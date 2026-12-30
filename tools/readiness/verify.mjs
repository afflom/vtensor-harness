// The model authorizes the structure. Each running worker must separately
// demonstrate activation, actual-width planning and restoration of the base.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as prior} from '../ordering/verify.mjs';
import {verify as delivery} from '../continuity/verify.mjs';
import {fixture,validate as checkBindings} from './check.mjs';

const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const source=path=>identity(readFileSync(path,'utf8'));
const count=n=>Number.isSafeInteger(n)&&n>=0;

export function validate(teams,base){
  const {layouts,demands,workspace}=teams;
  const owners=new Map();
  const commits=demands.filter(d=>d.graph!==undefined);
  assert.equal(layouts.length,commits.length);
  for(const [i,row] of layouts.entries()){
    const {width,compiled,reused,descriptors,owner,us}=row;
    assert([width,compiled,reused,descriptors,owner,us].every(count));
    assert(width>=base&&descriptors>0&&reused<=1);
    const prev=owners.get(owner);
    if(!prev){
      assert.equal(width,base);
      assert.equal(reused,0);
      assert.equal(compiled,1);
      owners.set(owner,{descriptors,initial:row,transitions:[]});
    }else{
      if(reused)assert.equal(descriptors,prev.descriptors);
      else prev.descriptors=descriptors;
      if(!compiled)assert(reused&&width===base);
      if(width>base)assert(compiled>0);
      prev.transitions.push(row);
    }
  }
  assert(owners.size>1);
  for(const [id,{transitions}] of owners){
    const records=commits.filter(d=>d.owner===id);
    assert.equal(records.length,transitions.length+1);
    assert.equal(records[0].graph,workspace.initial.minimum);
    for(const [i,row] of transitions.entries()){
      if(row.width===base)assert.equal(records[i+1].graph,workspace.initial.minimum);
    }
  }
  assert([...owners.values()].some(({transitions:ts})=>ts.some(
    (r,i)=>r.width>base&&r.reused&&ts.slice(i+1).some(n=>n.width===base&&n.reused&&!n.compiled)
  )),'No evidence of returning from a real prompt without rebuilding the minimum');
  return [...owners.values()];
}
export function plan(dir){
  const {build,teams}=read(dir,'result');
  const {runtime,execution}=read(dir,'emission').validation.prismModel.facets.desiredState;
  const parent=read('prism/ordering','emission').validation.prismModel.facets.desiredState;
  const {inputLayout,...schedule}=execution.schedule;
  assert.equal(runtime.native.providerSha256,parent.runtime.native.providerSha256);
  assert.deepEqual(schedule,{...parent.execution.schedule,previousProvider:runtime.native.providerSha256});
  assert.equal(inputLayout.source,source('native/readiness/host.diff'));
  assert.deepEqual(read(dir,'contractions').checks,read('prism/ordering','contractions').checks);
  const bindings=read(dir,'layouts');
  checkBindings(bindings);
  const workers=validate(teams,execution.context.parallelSequences);
  const steps=[];
  function add(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});return id;
  }
  const previous=add('verified-provider',prior('prism/ordering'));
  const plan=add('model-input-layout',{build,inputLayout,adapter:source('native/readiness/provider.diff')},previous);
  const bound=add('independent-binding',{fixture:source(fixture),bindings},plan);
  const ready=add('activation',workers.map(w=>w.initial),plan);
  const executionTrace=add('actual-demand',{workers,demands:teams.demands},ready,bound);
  add('continuation',delivery(dir),executionTrace);
  return {action:'create',initialCredits:build.credits,steps};
}
export function verify(dir){
  return check(plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  assert(action===undefined||action==='issue');
  if(action)writeRecord(join(dir,'equivalence.json'),await issue(plan(dir)));
  console.log(verify(dir));
}
