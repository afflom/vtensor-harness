// Check exact resumption through the ABI that created the evidence. A
// verified release alone does not prove that a continuation was restored.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as delivery} from '../words/verify.mjs';

const read=(dir,file)=>JSON.parse(readFileSync(join(dir,file+'.json')));
const positive=n=>Number.isSafeInteger(n)&&n>0;

export function validate(trial,build){
  for(const key of ['modelKappa','runtime','weights'])assert.equal(trial[key],build[key]);
  const {input,generated,retained,live,reopened,cold}=trial;
  assert(positive(input)&&positive(generated)&&positive(retained.bytes)&&positive(retained.cuts));
  assert.equal(retained.positions,input+generated-1);
  assert(retained.positions>input);
  assert.equal(cold.cached,0);
  assert(positive(cold.fresh)&&cold.fresh>input);
  for(const row of [live,reopened,cold]){
    assert.equal(row.cached+row.fresh,cold.fresh);
    assert(positive(row.fresh)&&Number.isFinite(row.elapsedMs)&&row.elapsedMs>0);
    assert.match(row.request,/^blake3:[0-9a-f]{64}$/);
    assert.match(row.answer,/^blake3:[0-9a-f]{64}$/);
    assert.equal(row.request,cold.request);
    assert.equal(row.answer,cold.answer);
  }
  assert.equal(live.cached,input);
  assert.equal(reopened.cached,input);
}

export function plan(dir,trial=read(dir,'probe')){
  const {build}=read(dir,'result');
  validate(trial,build);
  const steps=[];
  function step(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  }
  const parent=step('provider',{build,delivery:delivery(dir)});
  const predecessor=step('predecessor',{input:trial.input,generated:trial.generated,retained:trial.retained},parent);
  const live=step('live',trial.live,predecessor);
  const reopened=step('restore',trial.reopened,predecessor);
  const cold=step('independent',trial.cold,parent);
  step('numerical-equivalence',trial,live,reopened,cold);
  return {action:'create',initialCredits:build.credits,steps};
}

export function verify(dir){
  return check(plan(dir),read(dir,'continuation'));
}

if(import.meta.main){
  const [, ,dir,action]=process.argv;
  assert(action===undefined||action==='issue');
  if(action)writeRecord(join(dir,'continuation.json'),await issue(plan(dir)));
  console.log(verify(dir));
}
