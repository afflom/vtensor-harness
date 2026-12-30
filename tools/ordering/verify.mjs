import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {specialize} from '../../native/ordering/lower.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as prior} from '../coordinates/verify.mjs';
import {verify as delivery} from '../continuity/verify.mjs';
import {shapes,calls,sequence,hash,fixture} from './compare.mjs';

const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const positive=n=>Number.isSafeInteger(n)&&n>0;
export function validate(trial,model){
  const {runtime,execution}=model.facets.desiredState;
  const parent=read('prism/coordinates','emission').validation.prismModel.facets.desiredState;
  assert.equal(trial.prior,parent.runtime.native.providerSha256);
  assert.equal(trial.prior,execution.schedule.previousProvider);
  assert.equal(trial.current,runtime.native.providerSha256);
  assert.notEqual(trial.current,trial.prior);
  assert.deepEqual(execution.schedule.coordinates,parent.execution.schedule.coordinates);
  const {identity:seal,...ordering}=execution.schedule.ordering;
  assert.equal(seal,identity(ordering));
  const rust=readFileSync('decoder/prism/products/rank.rs','utf8');
  const {source,contract}=specialize({rust,key:ordering.relation});
  const adapter=readFileSync('native/ordering/prefix.rs','utf8');
  assert.deepEqual(ordering,{...contract,realization:identity(source+adapter)});
  assert.equal(trial.fixture,hash(fixture));
  assert(positive(trial.threads));
  const results=cases=>cases.map(({indices})=>indices);
  assert.deepEqual(results(trial.cases),results(trial.serial));
  for(const cases of [trial.cases,trial.serial])validateCases(cases);
  return ordering;
}
function validateCases(cases){
  assert.deepEqual(cases.map(({indices,samples,...dims})=>dims),shapes);
  for(const {width,count,rows,view,indices,samples} of cases){
    assert.match(indices,/^blake3:[a-f0-9]{64}$/);
    assert.deepEqual(samples.map(s=>s.provider),sequence);
    for(const {provider,ns,outputBytes} of samples){
      assert.equal(ns.length,calls);
      assert(ns.every(positive));
      const stride=view&&provider==='prior'?width:count;
      assert.equal(outputBytes,rows*stride*Int32Array.BYTES_PER_ELEMENT);
    }
  }
}
export function plan(dir){
  const {build}=read(dir,'result');
  const trial=read(dir,'ranking');
  const ordering=validate(trial,read(dir,'emission').validation.prismModel);
  const steps=[];
  function add(id,data,...requires){
    steps.push({id,payloadKappa:identity(data),requires});
    return id;
  }
  const parent=add('parent',prior('prism/coordinates'));
  const relation=add('ordering-relation',{relation:ordering.relation,program:ordering.program});
  const adapter=add('ordered-prefix',ordering,relation);
  const target=add('provider',build,parent,adapter);
  const comparison=add('ordered-indices',trial,parent,target);
  const pressure=add('workspace-replay',{
    sample:read('prism/ordering','pressure'),
    test:hash('tools/ordering/pressure.mjs'),
    admission:hash('tools/ordering/demand.diff')
  },parent,target);
  add('delivery',delivery(dir),comparison,pressure);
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
