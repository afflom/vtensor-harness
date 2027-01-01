// Retain the measurements needed to audit a selection independently of
// the checkpoint. The raw launches and their host snapshots stay local.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {select} from '../column-domain/settle.mjs';
const {sensitivity}=await import('../visit-price/observe.mjs');

export function meter(launch){
  const {module,elapsedMs,wallMs,readyMs,sourceBytes,transportPeakBytes,runtimePeakBytes,pins}=launch;
  const {routeMacs,routeCoefficients,operandEarlyBytes,operandPlacedBytes,operandShares}=pins;
  return {address:identity(launch),module,elapsedMs,wallMs,readyMs,sourceBytes,transportPeakBytes,
    runtimePeakBytes,routeMacs,routeCoefficients,operandEarlyBytes,operandPlacedBytes,operandShares};
}
export function price({control,candidate,initial,independent}){
  assert.notEqual(control,candidate);
  for(const id of [control,candidate])assert.match(id,/^[0-9a-f]{64}$/);
  const tasks=Object.keys(initial);
  assert.deepEqual(Object.keys(independent),tasks);
  const seen=new Set();
  const all={},second={};
  function clock({address,module,elapsedMs,wallMs,readyMs,...counts}){
    assert.match(address,/^blake3:[0-9a-f]{64}$/);
    assert(!seen.has(address),'Repeated launch');
    seen.add(address);
    assert(module===control||module===candidate);
    assert.deepEqual(Object.keys(counts).sort(),['sourceBytes','transportPeakBytes','runtimePeakBytes',
      'routeMacs','routeCoefficients','operandEarlyBytes','operandPlacedBytes','operandShares'].sort());
    assert(Object.values(counts).every(n=>Number.isSafeInteger(n)&&n>=0));
    return {candidate:module===candidate,elapsedMs,wallMs,readyMs};
  }
  for(const task of tasks){
    const first=initial[task].map(clock);
    second[task]=independent[task].map(clock);
    assert.equal(first.length,second[task].length);
    all[task]=first.concat(second[task]);
  }
  const checks={independent:select(second).observations,combined:select(all).observations};
  for(const [k,groups] of Object.entries(sensitivity(all)))
    groups.forEach((group,i)=>checks[k+'-without-'+i]=group);
  const gate=compileGate(checks)(checks);
  return {gate,selected:gate.eligible?candidate:control};
}
