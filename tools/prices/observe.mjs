// A changed numerical image must preserve the worker and all causal
// identities. Physical reads, work, observed time and occupancy can vary.
import assert from 'node:assert/strict';
import {verifyRun} from '../interleave/observe.mjs';
import {checkJoins} from '../joins/observe.mjs';
import {decision} from '../joins/promote.mjs';
import previous from '../../prism/joins/lifecycle.json' with {type:'json'};
import {lower} from './lower.mjs';

const {proof:{plan,names}}=lower();
export function account(pricing){
  assert.deepEqual(Object.keys(pricing).sort(),names.toSorted());
  for(const value of Object.values(pricing))assert(Number.isSafeInteger(value)&&value>=0);
  const {bindings,publishes,pending}=pricing;
  assert(publishes>0&&bindings>=publishes);
  const scheduled=plan.programs.reduce((n,k)=>n+pricing[k],0);
  // The first observation already computes one useful tile. The remainder
  // are the incremental proof obligations. The original count on these
  // same bindings is a counterfactual, not an original worker observation.
  const previousExtras=(plan.manifest.outputs.length+plan.rank.length-1)*bindings;
  const observedExtras=(plan.programs.length+plan.rank.length-1)*publishes;
  return {tiles:publishes+pending+scheduled,previousExtras,observedExtras};
}
function outcome(r,expected){
  assert.equal(r.operands,expected.operands);
  verifyRun(r,expected);
  checkJoins(r.pins,r.elapsedMs);
  for(const key of ['transportProducts','transportColumns','routeCoefficients','routeMacs'])
    assert.equal(r.pins[key],expected.pins[key],key);
}
export function verifySample(sample){
  for(const key of ['weights','headers','equations','binding','worker'])assert.deepEqual(sample[key],previous[key]);
  assert.notEqual(sample.wasmSha256,previous.wasmSha256);
  assert.deepEqual(sample.activation.prediction,previous.activation.prediction);
  assert.deepEqual(Object.keys(sample.runs).sort(),Object.keys(previous.runs).sort());
  for(const [name,expected] of Object.entries(previous.runs))outcome(sample.runs[name],expected);
  assert.equal(sample.runs.repeat.sourceBytes,0);
  assert.equal(sample.runs.cold.pins.siblingIssuedBytes,0);
  assert(sample.runs.trial.pins.siblingJoinedBytes>0);
  assert(sample.runs.prefill.pins.joinedBytes>0);
}

export function compare({generation,prefill}){
  const control=previous.wasmSha256,candidate=generation[0].module;
  assert.match(candidate,/^[a-f0-9]{64}$/);
  assert.notEqual(control,candidate);
  const votes={};
  const order=[candidate,control,control,candidate];
  for(const [name,rows,expected] of [['generation',generation,previous.runs.trial],['prefill',prefill,previous.runs.prefill]]){
    assert(rows.length&&rows.length%order.length===0);
    votes[name]=rows.map((r,i)=>{
      assert.equal(r.module,order[i%order.length]);
      assert.equal(r.workers,rows[0].workers);
      assert(r.readyMs>0&&r.wallMs>=r.elapsedMs+r.readyMs);
      assert.equal(r.usage.cached,0);
      outcome(r,expected);
      assert(!Object.hasOwn(r,'pricing'));
      for(const snapshot of [r.before,r.after]){
        assert(Number.isSafeInteger(snapshot.free)&&snapshot.free>=0);
        assert(snapshot.load.length&&snapshot.load.every(x=>Number.isFinite(x)&&x>=0));
      }
      return {candidate:r.module===candidate,elapsedMs:r.elapsedMs,wallMs:r.wallMs};
    });
  }
  const verdict=decision(votes);
  return {control,candidate,...verdict,selected:verdict.promote?candidate:control};
}

// Counters are cumulative within one instance. Check every intervening
// settlement and subtract snapshots only along that very same history.
export function history(sample){
  verifySample(sample);
  let last=Object.fromEntries(names.map(k=>[k,0]));
  const totals={};
  for(const [name,run] of Object.entries(sample.runs)){
    const p=run.pricing;
    const cumulative=account(p);
    for(const key of names)assert(p[key]>=last[key],key);
    const difference=Object.fromEntries(names.map(k=>[k,p[k]-last[k]]));
    if(!run.pins.transportProducts)assert(Object.values(difference).every(x=>x===0));
    totals[name]={cumulative,difference};
    last=p;
  }
  return totals;
}
