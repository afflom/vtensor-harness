// Qualification joins actual Linux and Chromium output with the independently
// admitted parent state. A faster fixture alone cannot issue a release.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {hostPair,verify as prior} from '../stream/verify.mjs';
import {deployed} from '../equations/verify.mjs';
import {comparison,overlap} from '../../.agents/skills/prism-host-performance/scripts/comparison.mjs';
import baseline from '../../prism/stream/browser.json' with {type:'json'};
import previous from '../../prism/stream/emission.json' with {type:'json'};
import reference from '../../prism/stream/numerical.json' with {type:'json'};
const source=f=>identity(readFileSync(f,'utf8'));
export function plan(dir,artifact=deployed()){
  const {checks,linux,web,shared,add,finish,browser}=hostPair(dir,'lanes',previous,artifact);
  assert.deepEqual(shared.stream,reference.linux);
  for(const [child,parent] of [[linux,reference.linux],[web,reference.browser]]){
    assert.equal(child.input,parent.output);
    assert.equal(child.inputReducer,parent.reducer);
    assert.notEqual(child.reducer,parent.reducer);
    assert.notEqual(child.output,parent.output);
    assert.deepEqual(child.contract,parent.contract);
    assert(Number.isSafeInteger(child.sites)&&child.sites>0);
  }
  assert.equal(linux.sites,web.sites);
  const {rejectedRows,rejectedWasm,...control}=checks;
  assert.deepEqual(control,reference.checks);
  assert(Number.isSafeInteger(rejectedRows)&&rejectedRows>0);
  assert(Number.isSafeInteger(rejectedWasm)&&rejectedWasm>0);
  const base=add('streaming-parent',prior('prism/stream'));
  const graph=add('row-obligations',{contract:linux.contract,sites:linux.sites},base);
  const pass=add('finite-producer',['native/lanes/pass.rs','native/lanes/Cargo.lock',
    'native/lanes/Cargo.toml','native/lanes/lower.mjs','native/lanes/lower.sh'].map(source),graph);
  const rejection=add('failed-row-effects',{rejectedRows,rejectedWasm,tests:['tools/lanes/boundaries.rs','tools/lanes/boundaries.sh','tools/lanes/rejection.rs','tools/lanes/rejection.mjs'].map(source)},pass);
  const equality=add('cross-host-equality',{control,tests:['tools/lanes/check.sh','tools/stream/trial.rs',
    'tools/check-radix.rs','tools/stream/pair.mjs','tools/equations/views.rs'].map(source)},pass);
  const paired=JSON.parse(readFileSync(join(dir,'comparison.json')));
  assert.deepEqual(paired.modules,[baseline.wasmSha256,browser.wasmSha256]);
  const measured=comparison(paired,[baseline,browser]);
  const traffic=overlap(JSON.parse(readFileSync(join(dir,'result.json'))).teams);
  const results=add('paired-execution',{measured,traffic,observations:identity(paired)},equality);
  return finish(add('complete-row',linux.reducer,rejection,equality,results));
}
export function verify(dir){
  return check(plan(dir),JSON.parse(readFileSync(join(dir,'equivalence.json'))));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  assert(action===undefined||action==='issue');
  if(action)writeRecord(join(dir,'equivalence.json'),await issue(plan(dir)));
  console.log(verify(dir));
}
