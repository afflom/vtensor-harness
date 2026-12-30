import assert from 'node:assert/strict';

// This is an order on the observations, not a prediction. Require
// a strict time saving with no observed loss in either measured dimension.
// A trade-off is unresolved without an explicit objective for that trade.
export function decision(samples,control,candidate){
  const ids=[control,candidate].map(w=>w.moduleSha256);
  assert.notEqual(...ids);
  const orders=new Set(),pairs=[];
  for(let i=0;i<samples.length;i+=ids.length){
    const pair=samples.slice(i,i+ids.length);
    const [a,b]=ids.map(id=>pair.find(x=>x.module===id));
    assert(a&&b,'incomplete pair');
    const reverse=pair[0]===b;
    orders.add(reverse);
    assert.deepEqual(a.usage,b.usage);
    assert.equal(a.usage.cached,0);
    for(const key of ['workers','sourceBytes','leafReads','firstVerifyBytes','firstInstallBytes','transportPeakBytes']){
      assert(Number.isSafeInteger(a[key])&&a[key]>0);
      assert.equal(a[key],b[key],key);
    }
    for(const trial of pair){
      assert(Number.isFinite(trial.elapsedMs)&&trial.elapsedMs>0);
      assert(Number.isSafeInteger(trial.localMicros)&&trial.localMicros>0);
    }
    pairs.push({reverse,elapsedMs:b.elapsedMs-a.elapsedMs,localMicros:b.localMicros-a.localMicros});
  }
  assert.equal(orders.size,ids.length);
  assert.equal(pairs.filter(p=>p.reverse).length,pairs.filter(p=>!p.reverse).length);
  const dominates=sign=>pairs.every(p=>sign*p.elapsedMs>0&&sign*p.localMicros>=0);
  const relation=dominates(1)?'control':dominates(-1)?'candidate':'incomparable';
  return {control,candidate,pairs,relation};
}
export function admit(observation,worker){
  const result=decision(observation.samples,observation.control,observation.candidate);
  if(worker===result.candidate.workerSha256)
    assert.equal(result.relation,'candidate','candidate lacks paired performance evidence');
  return result;
}
