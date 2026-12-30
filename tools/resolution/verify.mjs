// Bind graph-level comparisons to the actual predecessor and successor,
// independent of the packaged prompt, contention and continuation trials.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as continuation} from '../continuity/verify.mjs';

const read=(dir,file)=>JSON.parse(readFileSync(join(dir,file+'.json')));
const positive=n=>Number.isSafeInteger(n)&&n>0;

export function validate({prior,current,threads,cases},model,parent){
  const {execution,runtime}=model.facets.desiredState;
  assert.equal(prior,parent.facets.desiredState.runtime.native.providerSha256);
  assert.equal(prior,execution.schedule.previousProvider);
  assert.equal(current,runtime.native.providerSha256);
  assert.notEqual(current,prior);
  assert(positive(threads));
  assert(cases.some(c=>c.tokens===1&&c.columns>threads));
  assert(cases.some(c=>c.tokens>1&&c.streams>1));
  assert(cases.some(c=>c.columns===1));
  for(const {width,heads,columns,tokens,streams,calls,scores,samples} of cases){
    assert([width,heads,columns,tokens,streams,calls].every(positive));
    assert.match(scores,/^blake3:[0-9a-f]{64}$/);
    const teams=samples.map(({name,team,ns})=>{
      assert.equal(ns.length,calls);
      assert(ns.every(positive));
      return [name,team];
    });
    assert.deepEqual(teams,[['prior',threads],['current',threads],['current',threads],
      ['prior',threads],['current',1]]);
  }
}

export function plan(dir){
  const trial=read(dir,'index');
  const {build}=read(dir,'result');
  const model=read(dir,'emission').validation.prismModel;
  const parent=read('prism/continuity','emission').validation.prismModel;
  validate(trial,model,parent);
  const steps=[];
  function add(id,data,...requires){
    steps.push({id,payloadKappa:identity(data),requires});
    return id;
  }
  const previous=add('previous-delivery',continuation('prism/continuity'));
  const source=add('source',parent.modelKappa,previous);
  const target=add('target',{build,delivery:continuation(dir)},source);
  const compare=trial.cases.map((row,i)=>add('scores-'+i,row,source,target));
  add('equivalence',trial,...compare);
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
