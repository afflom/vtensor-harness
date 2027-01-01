import assert from 'node:assert/strict';
import {verifyRun,verifySample} from './observe.mjs';
import parent from '../../prism/pins/lifecycle.json' with {type:'json'};

// Only compare outcomes of the same operation on the same authority.
// Grouping, residency, bytes and verification are measured consequences.
export function compare(control,candidate,orders){
  verifySample(control);
  verifySample(candidate);
  const a=control.wasmSha256,b=candidate.wasmSha256;
  assert.equal(a,parent.wasmSha256);
  assert.notEqual(a,b);
  for(const [name,run] of Object.entries(candidate.runs)){
    assert.equal(run.operands,control.runs[name].operands,name);
  }
  const schedule=[b,a,a,b];
  assert(orders.length>0&&orders.length%schedule.length===0);
  for(const [i,run] of orders.entries()){
    assert.equal(run.module,schedule[i%schedule.length]);
    assert.equal(run.workers,control.activation.workers);
    verifyRun(run,parent.runs.prefill);
    assert.equal(run.operands,control.runs.prefill.operands);
    assert(run.readyMs>0&&run.wallMs>=run.elapsedMs+run.readyMs);
    for(const snapshot of [run.before,run.after]){
      assert(Number.isSafeInteger(snapshot.free)&&snapshot.free>=0);
      assert(snapshot.load.length&&snapshot.load.every(x=>Number.isFinite(x)&&x>=0));
    }
  }
  const summarize=module=>{
    const rows=orders.filter(r=>r.module===module);
    const mean=k=>rows.reduce((sum,row)=>sum+row[k],0)/rows.length;
    return {module,elapsedMs:mean('elapsedMs'),wallMs:mean('wallMs'),readyMs:mean('readyMs'),
      sourceBytes:mean('sourceBytes'),localMicros:mean('localMicros'),
      runtimePeakBytes:Math.max(...rows.map(r=>r.runtimePeakBytes)),
      transportPeakBytes:Math.max(...rows.map(r=>r.transportPeakBytes))};
  };
  const deltas=[];
  for(let i=0;i<orders.length;i+=2){
    const pair=orders.slice(i,i+2);
    const [x,y]=[a,b].map(id=>pair.find(r=>r.module===id));
    deltas.push({elapsedMs:y.elapsedMs-x.elapsedMs,wallMs:y.wallMs-x.wallMs});
  }
  return {control:summarize(a),candidate:summarize(b),deltas};
}
