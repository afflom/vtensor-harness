import {historical} from "../factors/history.mjs";
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {prove} from '../../native/stream/lower.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as prior,deployed} from '../equations/verify.mjs';
import {verifyBrowser,verifyOutcomes} from '../equations/browser.mjs';
import {validate} from '../readiness/verify.mjs';
import {verify as delivery} from '../continuity/verify.mjs';
import previous from '../../prism/equations/emission.json' with {type:'json'};
import snapshot from '../../bare-metal/context/checks/integer/decoder.json' with {type:'json'};

const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const source=f=>identity(readFileSync(f,'utf8'));
export function hostPair(dir,layer,previous,artifact){
  const {build,teams}=read(dir,'result');
  const {validation}=read(dir,'emission');
  assert(validation.complete&&validation.semanticValid&&!validation.contradictions.length);
  const {execution,runtime}=validation.prismModel.facets.desiredState;
  const {[layer]:stream,previousProvider,routed,...shared}=execution.schedule;
  const parent=previous.validation.prismModel.facets.desiredState;
  const {routed:old,previousProvider:ancestor,...unchanged}=parent.execution.schedule;
  assert.deepEqual(shared,unchanged);
  assert.equal(previousProvider,parent.runtime.native.providerSha256);
  assert.notEqual(runtime.native.providerSha256,previousProvider);
  assert.notEqual(routed.backend,old.backend);
  assert.deepEqual({...routed,backend:old.backend},old);
  const browser=read(dir,'browser');
  if(artifact===undefined)verifyOutcomes(browser);
  else verifyBrowser(browser,historical(artifact,browser.wasmSha256));
  assert.equal(build.weights,browser.weights);
  assert.deepEqual(shared.equations.contract,browser.equations.contract);
  const {linux,browser:web,checks}=read(dir,'numerical');
  assert.deepEqual(linux,stream);
  assert.deepEqual(web.contract,linux.contract);
  assert.equal(linux.reducer,web.reducer);
  const workers=validate(teams,execution.context.parallelSequences);
  const steps=[];
  function add(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});return id;
  }
  function finish(numerical){
    const service=add('linux-provider',{build,linux,workers},numerical);
    const wasm=add('browser-provider',web,numerical);
    const results=add('browser-outcomes',browser,wasm);
    const state=add('linux-continuation',delivery(dir),service);
    add('ordered-successor',linux.contract.barrier,state,results);
    return {action:'create',initialCredits:build.credits,steps};
  }
  return {checks,linux,web,browser,shared,add,finish};
}

export function plan(dir,artifact){
  const {checks,linux,web,browser,shared,add,finish}=hostPair(dir,'stream',previous,artifact);
  assert.deepEqual(checks,read('prism/equations','numerical'));
  assert.equal(linux.input,shared.equations.adapter.output);
  assert.equal(web.input,browser.equations.adapter.output);
  assert.deepEqual(linux.contract,prove(undefined,snapshot.admission));
  const base=add('typed-equations',prior('prism/equations'));
  const graph=add('indexed-equivalence',linux.contract,base);
  // Replay the exact release source. The call to prove above also requires
  // today's indexed compiler to establish the identical numerical laws.
  const rewrite=add('producer-consumer',['native/stream/pass.rs','native/stream/Cargo.lock',
    'native/stream/lower.mjs','tools/stream/inputs.mjs','prism/stream/indexed.mjs.txt'].map(source),graph);
  const numerical=add('cross-host-equality',{checks,tests:['tools/check-radix.rs','tools/stream/check.sh',
    'tools/stream/trial.rs','tools/stream/pair.mjs','tools/equations/views.rs'].map(source)},rewrite);
  return finish(numerical);
}
export function verify(dir){
  return check(plan(dir),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  assert(action===undefined||action==='issue');
  if(action)writeRecord(join(dir,'equivalence.json'),await issue(plan(dir,deployed())));
  console.log(verify(dir));
}
