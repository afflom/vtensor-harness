import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {prove} from '../../native/stream/lower.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as prior,deployed} from '../equations/verify.mjs';
import {verifyBrowser} from '../equations/browser.mjs';
import {validate} from '../readiness/verify.mjs';
import {verify as delivery} from '../continuity/verify.mjs';
import previous from '../../prism/equations/emission.json' with {type:'json'};
import snapshot from '../../bare-metal/context/checks/integer/decoder.json' with {type:'json'};

const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const source=f=>identity(readFileSync(f,'utf8'));
export function plan(dir,artifact=deployed()){
  const {build,teams}=read(dir,'result');
  const {validation}=read(dir,'emission');
  assert(validation.complete&&validation.semanticValid&&!validation.contradictions.length);
  const {execution,runtime}=validation.prismModel.facets.desiredState;
  const {stream,previousProvider,routed,...shared}=execution.schedule;
  const parent=previous.validation.prismModel.facets.desiredState;
  const {routed:old,previousProvider:ancestor,...unchanged}=parent.execution.schedule;
  assert.deepEqual(shared,unchanged);
  assert.equal(previousProvider,parent.runtime.native.providerSha256);
  assert.notEqual(runtime.native.providerSha256,previousProvider);
  assert.notEqual(routed.backend,old.backend);
  assert.deepEqual({...routed,backend:old.backend},old);
  const browser=read(dir,'browser');
  verifyBrowser(browser,artifact);
  assert.equal(build.weights,browser.weights);
  assert.deepEqual(shared.equations.contract,browser.equations.contract);
  const {linux,browser:web,checks}=read(dir,'numerical');
  assert.deepEqual(checks,read('prism/equations','numerical'));
  assert.deepEqual(linux,stream);
  assert.equal(linux.input,shared.equations.adapter.output);
  assert.equal(web.input,browser.equations.adapter.output);
  assert.equal(linux.reducer,web.reducer);
  assert.deepEqual(linux.contract,prove(undefined,snapshot.admission));
  assert.deepEqual(web.contract,linux.contract);
  const workers=validate(teams,execution.context.parallelSequences);
  const steps=[];
  function add(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});return id;
  }
  const base=add('typed-equations',prior('prism/equations'));
  const graph=add('indexed-equivalence',linux.contract,base);
  const rewrite=add('producer-consumer',['native/stream/pass.rs','native/stream/Cargo.lock',
    'native/stream/lower.mjs','tools/stream/inputs.mjs','bare-metal/context/system/indexed.mjs'].map(source),graph);
  const numerical=add('cross-host-equality',{checks,tests:['tools/check-radix.rs','tools/stream/check.sh',
    'tools/stream/trial.rs','tools/stream/pair.mjs','tools/equations/views.rs'].map(source)},rewrite);
  const service=add('linux-provider',{build,linux,workers},numerical);
  const wasm=add('browser-provider',web,numerical);
  const results=add('browser-outcomes',browser,wasm);
  const state=add('linux-continuation',delivery(dir),service);
  add('ordered-successor',linux.contract.barrier,state,results);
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
