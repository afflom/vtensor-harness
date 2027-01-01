import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {checkJoins,verifySample as verifyParent} from '../joins/observe.mjs';
import {verifyPins} from '../pins/sample.mjs';
import {decision} from '../joins/promote.mjs';
import {physical} from '../pareto/account.mjs';
import {differences} from '../strip/account.mjs';
import {extra} from './lower.mjs';
import control from '../../prism/joins/lifecycle.json' with {type:'json'};

export function audit(r){
  const p=r.pins;
  for(const k of Object.values(extra))assert(Number.isSafeInteger(p[k])&&p[k]>=0,k);
  assert.equal(p.withdrawnBytes,0);
  assert.equal(p.openedViews,p.requestedViews);
  assert.equal(p.openedViews,r.leafReads);
  assert.equal(p.openedBytes,r.localBytes);
  assert.equal(p.openedBytes,p.operandEarlyBytes);
  assert(p.joinedViews<=p.requestedViews);
  assert.equal(p.joinedViews===0,p.joinedBytes===0);
  assert(p.joinedViews>=p.concurrentProofJobs);
  assert(p.joinedViews>=p.transportFrontiers);
}
export function verifySample(sample){
  verifyParent(sample);
  assert.notEqual(sample.worker.workerSha256,control.worker.workerSha256);
  for(const r of Object.values(sample.runs))audit(r);
  assert(sample.runs.prefill.pins.joinedViews>0);
  assert.equal(sample.runs.repeat.pins.requestedViews,0);
}
const worker=r=>r.worker.workerSha256;
export function evaluate(sample,trials){
  verifySample(sample);
  const incumbent=worker(control),candidate=worker(sample);
  const workloads={},records={},sensitivity={};
  assert.deepEqual(Object.keys(trials).sort(),['generation','prefill']);
  const pair=[sample,control],block=pair.concat(pair.toReversed());
  const order=block.concat(block.map(v=>v===sample?control:sample));
  // Workload identity is independent of insertion order. Keep each measured launch order intact.
  for(const name of Object.keys(trials).sort()){
    const rows=trials[name];
    const expected=control.runs[name==='generation'?'trial':'prefill'];
    assert.equal(rows.length,order.length);
    records[name]=[];
    workloads[name]=rows.map((row,i)=>{
      const version=order[i];
      assert.deepEqual(row.worker,version.worker);
      assert.equal(row.binding,identity(version.binding.modules));
      for(const key of ['workers','verifiedBytes','loaderBytes','routingWidth','rowProofBytes','transportPeakBytes'])
        assert.equal(row[key],rows[0][key],key);
      for(const key of ['routeMacs','routeCoefficients','transportColumns','transportProducts'])
        assert.equal(row.pins[key],expected.pins[key],key);
      if(name==='prefill'){
        assert.equal(row.sourceBytes,rows[0].sourceBytes);
        assert.equal(row.leafReads,rows[0].leafReads);
      }
      for(const snapshot of [row.before,row.after]){
        assert(Number.isSafeInteger(snapshot.freeBytes)&&snapshot.freeBytes>=0);
        assert(snapshot.load.length&&snapshot.load.every(x=>Number.isFinite(x)&&x>=0));
      }
      const r={...row,module:worker(row),otherSourceBytes:row.sourceBytes-row.localBytes-row.rowProofReads};
      assert.deepEqual(r.scores,expected.scores);
      assert.deepEqual(r.usage,expected.usage);
      assert.equal(r.usage.cached,0);
      assert(r.readyMs>0&&r.wallMs>=r.readyMs+r.elapsedMs);
      assert.equal(r.unconfirmed,0);
      verifyPins(r.pins);
      assert.equal(r.pins.operandAbandonedBytes,0);
      assert(Number.isSafeInteger(r.otherSourceBytes)&&r.otherSourceBytes>=0);
      for(const prefix of ['first','within','cross']){
        assert.equal(r[prefix+'VisitBytes'],r[prefix+'ReadBytes']+r[prefix+'ResidentBytes']);
        assert(r[prefix+'VerifyBytes']<=r[prefix+'ReadBytes']);
      }
      checkJoins(r.pins,r.elapsedMs);
      if(version===sample)audit(r);
      records[name].push(physical(r));
      return {candidate:version===sample,elapsedMs:r.elapsedMs,wallMs:r.wallMs};
    });
    sensitivity[name]=differences(rows,worker,incumbent,candidate,{
      wallMs:r=>r.wallMs,inferenceMs:r=>r.elapsedMs,transportWaitUs:r=>r.pins.transportWaitMicros,
      hashUs:r=>r.hashMicros,placedBytes:r=>r.pins.operandPlacedBytes
    });
  }
  const result=decision(workloads);
  return {control:incumbent,candidate,...result,selected:result.promote?candidate:incumbent,records,sensitivity};
}
