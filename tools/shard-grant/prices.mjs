// Only publish the clocks, physical counters and addresses. Recompute the
// release decision with the same rank function as the full local trace.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {rank} from './observe.mjs';
import baseline from '../../prism/linear-use/lifecycle.json' with {type:'json'};

const counts=['routeMacs','routeCoefficients','transportColumns','operandPins','operandDrains',
  'concurrentProofBytes','demandProofBytes','sharedProofBytes','siblingIssuedBytes','siblingJoinedBytes','transportWaitMicros','dictionaryTransfers','dictionarySelections','dictionaryReuses','dictionaryBytes','operandPlacedBytes','operandShares'];
const exposure=['grantBatches','relatedGrants','firstSelections','crossFileGrants','crossFileTableBytes'];
const physical=['sourceBytes','verificationBytes','transportPeakBytes','runtimePeakBytes'];
export function measure(control,candidate,...blocks){
  const meter=r=>{
    const module=r.worker.workerSha256;
    const fields=module===candidate?[...counts,...exposure]:counts;
    return {address:identity(r),module,elapsedMs:r.elapsedMs,readyMs:r.readyMs,wallMs:r.wallMs,
      ...Object.fromEntries(physical.map(k=>[k,r[k]])),...Object.fromEntries(fields.map(k=>[k,r.pins[k]]))};
  };
  const [initial,independent]=blocks.map(block=>
    Object.fromEntries(Object.entries(block).map(([task,rows])=>[task,rows.map(meter)])));
  return {control,candidate,initial,independent};
}
export function replay({control,candidate,initial,independent}){
  assert.equal(control,baseline.worker.workerSha256);
  assert.match(candidate,/^[a-f0-9]{64}$/);
  assert.notEqual(control,candidate);
  const tasks=Object.keys(initial);
  assert.deepEqual(tasks,['generation','prefill']);
  assert.deepEqual(tasks,Object.keys(independent));
  const seen=new Set(),second={},all={};
  function clock({address,module,elapsedMs,wallMs,readyMs,...work}){
    assert.match(address,/^blake3:[0-9a-f]{64}$/);
    assert(!seen.has(address),'Repeated launch');
    seen.add(address);
    assert(module===candidate||module===control);
    assert.deepEqual(Object.keys(work),[...physical,...counts,...(module===candidate?exposure:[])]);
    assert(Object.values(work).every(n=>Number.isSafeInteger(n)&&n>=0));
    assert.equal(work.operandPins,work.operandDrains);
    if(module===candidate){
      assert(work.crossFileGrants>0&&work.crossFileGrants<=work.relatedGrants);
      assert(work.crossFileTableBytes>0&&work.crossFileTableBytes<=work.dictionaryBytes);
      assert(work.grantBatches>0&&work.relatedGrants>0&&work.siblingJoinedBytes>0);
      assert.equal(work.grantBatches+work.relatedGrants,work.dictionaryTransfers);
      assert.equal(work.firstSelections+work.dictionaryReuses,work.dictionarySelections);
      assert.equal(work.firstSelections,work.dictionaryTransfers);
      assert.equal(work.siblingIssuedBytes,work.siblingJoinedBytes);
    }
    assert([elapsedMs,wallMs,readyMs].every(x=>Number.isFinite(x)&&x>0));
    assert(wallMs>=readyMs+elapsedMs);
    return {candidate:module===candidate,elapsedMs,wallMs,readyMs};
  }
  for(const task of tasks){
    const a=initial[task],b=independent[task];
    assert.equal(a.length,b.length);
    for(const r of [...a,...b]){
      for(const k of ['verificationBytes','routeMacs','routeCoefficients','transportColumns','transportPeakBytes'])
        assert.equal(r[k],a[0][k],k);
    }
    const first=a.map(clock);
    second[task]=b.map(clock);
    all[task]=first.concat(second[task]);
  }
  const independentGate=rank(second).gate,combinedGate=rank(all).gate;
  return {independentGate,combinedGate,selected:independentGate.eligible&&combinedGate.eligible?candidate:control};
}
