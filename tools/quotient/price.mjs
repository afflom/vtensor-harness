// A prefill comparison can rule out a candidate. It cannot by itself
// qualify generation, rank-only execution or a complete deployment.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {decision} from '../joins/promote.mjs';
import {verifyRun} from '../interleave/observe.mjs';
import {verify as arithmetic} from './verify.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import reference from '../../prism/settle/lifecycle.json' with {type:'json'};
import binding from '../../prism/quotient/binding.json' with {type:'json'};
import receipt from '../../prism/quotient/equivalence.json' with {type:'json'};
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
export function price(team,trials){
  assert.equal(team.proof,identity(binding));
  assert.equal(team.rows,binding.tileRows);
  assert(Number.isSafeInteger(team.columns)&&team.columns>0);
  assert.equal(team.target.length,binding.target.length);
  for(const [i,key] of team.target.entries()){
    assert.match(key,/^blake3:[0-9a-f]{64}$/);
    assert(![binding.source[i],binding.target[i]].includes(key));
  }
  const {wasmSha256:control,runs:{prefill}}=reference;
  const candidate=trials[0].module;
  assert.match(candidate,/^[0-9a-f]{64}$/);
  assert.notEqual(candidate,control);
  const order=[candidate,control,control,candidate];
  assert.deepEqual(trials.map(x=>x.module),order);
  assert.equal(new Set(trials.map(x=>identity(x))).size,trials.length);
  const observations=trials.map(r=>{
    verifyRun(r,prefill);
    assert.equal(r.operands,prefill.operands);
    assert.equal(r.usage.cached,0);
    assert(r.workers>0&&r.workers===trials[0].workers);
    assert(r.readyMs>0&&r.wallMs>=r.readyMs+r.elapsedMs);
    for(const key of ['transportProducts','transportColumns','routeCoefficients','routeMacs'])
      assert.equal(r.pins[key],prefill.pins[key]);
    for(const key of ['support','dispatch'])assert(!Object.hasOwn(r,key));
    return {candidate:r.module===candidate,elapsedMs:r.elapsedMs,wallMs:r.wallMs};
  });
  const comparison=decision({prefill:observations});
  return {control,candidate,prefill:comparison};
}

export function plan(dir){
  const prior=arithmetic(dir);
  const team=read(dir,'team'),trials=read(dir,'trials');
  const result=price(team,trials);
  assert.notEqual(result.candidate,read(dir,'prefill').module);
  const steps=[];
  function add(id,value,files,...requires){
    const sources=files.map(file=>[file,identity(readFileSync(file,'utf8'))]);
    steps.push({id,requires,payloadKappa:identity({value,sources})});
    return id;
  }
  const support=add('arithmetic',prior,['tools/quotient/verify.mjs']);
  const executable=add('shared',team,['tools/quotient/team.mjs','tools/quotient/measure.sh'],support);
  const clocks=add('orders',trials,['tools/quotient/trial.mjs','tools/scaled/trial.mjs'],executable);
  add('prefill',result,['tools/quotient/price.mjs','tools/joins/promote.mjs','test/browser-quotient-price.test.mjs'],clocks);
  return {result,graph:{action:'create',steps,initialCredits:receipt.checkpoint.credits}};
}
export function verify(dir){
  const {result,graph}=plan(dir);
  assert.deepEqual(result,read(dir,'price'));
  return check(graph,read(dir,'timing'));
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  if(mode==='issue'){
    const {result,graph}=plan(dir);
    const record=await issue(graph);
    check(graph,record);
    writeRecord(join(dir,'price.json'),result);
    writeRecord(join(dir,'timing.json'),record);
  }
  console.log(verify(dir));
}
