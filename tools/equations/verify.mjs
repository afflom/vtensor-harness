// The Console seals dependencies. Numerical equality is a separate,
// executable obligation on each target.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {compile} from '../../native/equations/compiler.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as prior,validate} from '../readiness/verify.mjs';
import {verify as delivery} from '../continuity/verify.mjs';
import {verifyBrowser,verifyOutcomes} from './browser.mjs';
import previous from '../../prism/readiness/emission.json' with {type:'json'};

const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const source=path=>identity(readFileSync(path,'utf8'));
export function deployed(){
  const dir='_app/immutable/assets';
  const names=readdirSync(dir).filter(name=>name.endsWith('.wasm'));
  assert.equal(names.length,1);
  assert(readFileSync('service-worker.js','utf8').includes(join(dir,names[0])));
  return readFileSync(join(dir,names[0]));
}
export function plan(dir){
  const {build,teams}=read(dir,'result');
  const {validation}=read(dir,'emission');
  assert(validation.complete&&validation.semanticValid&&!validation.contradictions.length);
  const {execution,runtime}=validation.prismModel.facets.desiredState;
  const {equations,previousProvider,routed,...shared}=execution.schedule;
  const parent=previous.validation.prismModel.facets.desiredState;
  const {routed:old,previousProvider:ancestor,...unchanged}=parent.execution.schedule;
  assert.deepEqual(shared,unchanged);
  assert.equal(previousProvider,parent.runtime.native.providerSha256);
  assert.notEqual(runtime.native.providerSha256,previousProvider);
  assert.notEqual(routed.backend,old.backend);
  assert.deepEqual({...routed,backend:old.backend},old);
  const browser=read(dir,'browser');
  verifyOutcomes(browser);
  assert.equal(build.weights,browser.weights);
  assert.deepEqual(equations.contract,browser.equations.contract);
  const {primitives,...compiled}=equations.contract;
  assert.deepEqual(compiled,compile().contract);
  assert.equal(equations.adapter.host,'linux');
  const checks=read(dir,'numerical');
  assert.deepEqual(Object.keys(checks).sort(),['connections','normalizations','randomContractions','stateAndScoreWords']);
  assert(Object.values(checks).every(v=>Number.isSafeInteger(v)&&v>0));
  const workers=validate(teams,execution.context.parallelSequences);
  const steps=[];
  function add(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});return id;
  }
  const host=add('prior-readiness',prior('prism/readiness'));
  const domain=add('typed-operations',{compiled,primitives,source:source('native/equations/domain.json')});
  const lowering=add('ordered-effects',{compiler:source('native/equations/compiler.mjs'),
    adapter:source('native/equations/lower.mjs')},domain);
  const numerical=add('numerical-equality',{checks,tests:['tools/check-radix.rs','tools/equations/check.sh',
    'tools/equations/views.rs'].map(source)},lowering);
  const linux=add('linux-provider',{build,equations,workers},host,numerical);
  const web=add('browser-provider',browser.equations,numerical);
  const results=add('browser-outcomes',browser,web);
  const continuation=add('linux-continuation',delivery(dir),linux);
  add('shared-execution',compiled.program,continuation,results);
  return {action:'create',initialCredits:build.credits,steps};
}
export function verify(dir){
  return check(plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  assert(action===undefined||action==='issue');
  if(action)verifyBrowser(read(dir,"browser"),deployed());
  if(action)writeRecord(join(dir,'equivalence.json'),await issue(plan(dir)));
  console.log(verify(dir));
}
