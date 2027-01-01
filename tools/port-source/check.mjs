import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {labels,clocks} from './clock.mjs';
import {diagnostic,metrics} from './history-probe.mjs';
import {hash} from '../pins/lower.mjs';

// The instrumented build has no vote in worker selection. The three
// disjoint delivery classes partition the same authorized peer requests.
export function reconcile(p){
  for(const k of Object.values(clocks))assert(Number.isSafeInteger(p[k])&&p[k]>=0,k);
  const count=end=>labels.reduce((n,name)=>n+p[name+end],0);
  const groups=count('Last'),tail=count('TailUs');
  assert(groups>0&&groups<=p.phaseExperts);
  assert.equal(p.phaseArrivalUs,p.transportWaitMicros);
  assert(Math.abs(tail-p.lastReadUs-p.lastCheckUs)<=groups);
  assert(tail<=p.allLeafUs+groups);
  assert(p.allLeafUs<=p.phaseArrivalUs+p.phaseSettleUs+groups);
  assert.equal(p.demandLeaves+p.grantLeaves,p.leafReads);
  assert.equal(p.joinedLeaves,p.issuedLeaves);
  for(const label of labels)if(!p[label+'Last'])assert.equal(p[label+'TailUs'],0);
  assert(p.JoinedSourceLast<=p.sourceJoins&&p.RevisitedSourceLast<=p.revisitedBindings&&p.FirstSourceLast<=p.distinctBindings);
  for(const k of [...metrics,'sourceBinds','sourceJoins','peerViews','proofLanes',
    'localBytes','leafReads','operandPlacedBytes','peerViewBytes'])
    assert(Number.isSafeInteger(p[k])&&p[k]>=0,k);
  assert.equal(p.distinctBindings+p.revisitedBindings,p.sourceBinds);
  assert.equal(p.sourceBinds+p.sourceJoins,p.peerViews);
  assert(p.peerViews<=p.leafReads&&p.peerViewBytes<=p.localBytes);
  assert(p.interveningViews>=p.revisitedBindings);
  if(!p.revisitedBindings)assert.equal(p.interveningViews,0);
  for(const [n,time] of [[p.distinctBindings,p.sourceFirstIssueUs],[p.revisitedBindings,p.sourceReissueUs],
    [p.sourceJoins,p.sourceJoinIssueUs]])if(!n)assert.equal(time,0);
}
export async function validate(rows,control,suffix){
  const {next,binding}=await diagnostic();
  assert.equal(hash(next),binding.operand.prelude);
  assert.deepEqual(rows.map(r=>r.name),['prefill','trial']);
  for(const {variant,name,worker,wasmSha256,binding:key,usage,scores,costs,elapsedMs} of rows){
    assert.equal(variant,'bindings');
    assert.equal(worker.modelKappa,control.worker.modelKappa);
    if(suffix!==undefined)assert.equal(worker.workerSha256,hash(next+suffix));
    assert.equal(wasmSha256,control.wasmSha256);
    assert.equal(key,identity(binding));
    const expected=control.runs[name];
    assert.deepEqual(usage,expected.usage);
    assert.deepEqual(scores,expected.scores);
    assert(elapsedMs>0);
    for(const k of ['routeMacs','routeCoefficients','transportColumns','transportProducts'])
      assert.equal(costs[k],expected.pins[k],k);
    for(const k of ['rankDisplacedBytes','poolRetiredBytes','rankClaimBytes','rankReleaseBytes',
      'sourceBytes','runtimePeakBytes','transportPeakBytes','transportWaitMicros'])
      assert(Number.isSafeInteger(costs[k])&&costs[k]>=0,k);
    reconcile(costs);
  }
  return binding;
}

// Only owner-clock boundaries are additive. The observed posting costs
// are nested in these intervals and cannot be counted a second time.
export function intervals({elapsedMs,costs:p}){
  reconcile(p);
  const total=Math.round(elapsedMs*1000);
  const publication=p.phaseSetupUs+p.phaseArrivalUs+p.phaseSettleUs+p.phasePublishUs;
  const tail=labels.reduce((sum,k)=>sum+p[k+'TailUs'],0);
  const beforeLast=p.allLeafUs-tail;
  const otherPublication=publication-p.allLeafUs;
  const outside=total-publication-p.phaseGrantUs;
  const us={outside,advance:p.phaseGrantUs,otherPublication,beforeLast,tail};
  // Each group rounds its own subintervals. Expose differences in the
  // observations, never silently clamp them to zero.
  assert(Object.values(us).every(n=>Number.isSafeInteger(n)&&n>=0));
  assert.equal(Object.values(us).reduce((s,n)=>s+n,0),total);
  return us;
}
