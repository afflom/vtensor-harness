// Execute Desktop's placement expression on complete observations. A fresh
// launch is indivisible here. No per-product rate is inferred from it.
import assert from 'node:assert/strict';
import {pricing} from '../../bare-metal/context/system/algebra.mjs';
import {evaluator} from '../../prism/obligations/evaluate.mjs';
import {decision} from '../joins/promote.mjs';

export function quote(runs){
  const incumbent=runs.filter(r=>!r.candidate);
  const proposed=runs.filter(r=>r.candidate);
  assert(incumbent.length>0&&incumbent.length===proposed.length);
  for(const r of runs){
    assert.equal(typeof r.candidate,'boolean');
    assert([r.elapsedMs,r.wallMs,r.readyMs].every(n=>Number.isFinite(n)&&n>0));
    assert(r.wallMs>=r.elapsedMs+r.readyMs);
  }
  // Each observed launch owns one complete workload with a single
  // settlement. Its activation was absent before launch. All intervals
  // are mutually exclusive, including the residual browser overhead.
  const samples=(xs,f)=>({count:xs.length,ms:xs.reduce((t,x)=>t+f(x),0)});
  const direct=samples(incumbent,x=>x.wallMs);
  const lookup=samples(proposed,x=>x.elapsedMs);
  const build=samples(proposed,x=>x.readyMs);
  const bind=samples(proposed,x=>x.wallMs-x.readyMs-x.elapsedMs);
  const rate={direct,lookup,build,bind};
  const program=pricing(),n=proposed.length;
  const values=[n,1,1,n,direct,lookup,bind,build];
  const operators={
    multiply:(a,b)=>a*b,
    quote:(r,count)=>{assert.equal(r.count,count);return r.ms;},
    add:(a,b)=>a+b,less:(a,b)=>a<b
  };
  const [less]=evaluator(program,operators)(...values);
  assert.equal(typeof less,'boolean');
  return {relation:program.key,rate,less};
}
export function select(workloads){
  const placement={},wins=[],losses=[];
  for(const [workload,records] of Object.entries(workloads)){
    const forward=quote(records);
    const reversed=quote(records.map(r=>({...r,candidate:!r.candidate})));
    assert(!(forward.less&&reversed.less));
    placement[workload]=forward;
    const observe=(clock,faster,slower)=>{
      if(faster)wins.push({workload,clock});
      if(slower)losses.push({workload,clock});
    };
    const a=forward.rate.lookup.ms,b=reversed.rate.lookup.ms;
    observe('elapsedMs',a<b,b<a);
    observe('wallMs',forward.less,reversed.less);
  }
  const promote=wins.length>0&&!losses.length;
  // Check both the compiled ranking and every regressed interval against
  // the independent, unchanged release contract.
  const prior=decision(workloads);
  assert.equal(promote,prior.promote);
  assert.deepEqual(losses,prior.regressions);
  return {observations:prior.observations,regressions:losses,promote,placement};
}
