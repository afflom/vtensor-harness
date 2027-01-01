import {verify} from './verify.mjs';
import {read,tasks} from '../residual/compare.mjs';
import {stalls} from '../residual/pressure.mjs';
const table=(fields,rows)=>[fields,fields.map(()=>'---'),...rows].map(r=>'| '+r.join(' | ')+' |').join('\n');
const fmt=x=>x.toLocaleString('en-US');
const secs=x=>(x/1000).toFixed(3);
const average=(rows,f)=>fmt(Math.round(rows.reduce((a,r)=>a+f(r),0)/rows.length));
export function report(dir){
  const seal=verify(dir);
  const {selection,decision,limits,sites,clocks,oracle,work:visits}=read(dir,'selection');
  const {combined}=selection;
  const cases=read(dir,'rows').observations;
  const isolated=[true,false].map(single=>{
    const group=cases.filter(r=>(r.columns===1)===single);
    const totals=group.map(({times})=>times.map(pair=>pair.reduce((a,b)=>a+b,0)/pair.length));
    return [single?'single':'shared',group.length,totals.filter(([a,b])=>b<a).length,
      ...[0,1].map(i=>totals.reduce((total,row)=>total+row[i],0).toFixed(3))];
  });
  const timing=['initial','independent','combined'].flatMap(stage=>selection[stage].observations.map(
    r=>[stage,r.workload,r.clock,r.pairs,secs(r.control),secs(r.candidate)]));
  const intervals=[],movement=[],costs=[],pressure=[],traffic=[],work=[];
  for(const k of tasks){
    const all=[...read(dir,k),...read(dir,'confirmation/'+k)];
    for(const image of ['control','candidate']){
      const rows=all.filter(r=>r.module===combined[image]);
      const mean=f=>average(rows,f);
      const peak=key=>fmt(Math.max(...rows.map(r=>r[key])));
      costs.push([k,image,mean(r=>r.pins.routeMacs),mean(r=>r.sourceBytes),mean(r=>r.withinReadBytes),
        mean(r=>r.pins.transportWaitMicros),peak('transportPeakBytes'),peak('runtimePeakBytes')]);
      traffic.push([k,image,...['operandPrepares','operandShares','operandAcquires','operandEarlyBytes',
        'concurrentProofJobs','demandProofJobs','proofReturnBytes'].map(name=>mean(r=>r.pins[name]))]);
      const segments=clocks[k].filter(r=>r.module===combined[image]);
      intervals.push([k,image,...['readyMs','throughLastPayloadMs','remainingMs','otherMs'].map(key=>
        secs(segments.reduce((n,r)=>n+r[key],0)/segments.length))]);
      movement.push([k,image,...['firstReadBytes','withinResidentBytes','withinReadBytes','withinVerifyBytes'].map(key=>mean(r=>r[key]))]);
      const times=rows.map(r=>r.elapsedMs);
      pressure.push([k,image,secs(Math.min(...times)),secs(Math.max(...times)),
        ...['cpu','memory','io'].map(key=>mean(r=>stalls(r)[key]))]);
    }
    for(const [phase,row] of Object.entries(visits[k])){
      work.push([k,phase,fmt(row.blocks),fmt(row.products),fmt(row.copyBytes)]);
    }
  }
  return [
    '# Lending shared coefficients in the browser',
    '**'+(decision.eligible?'Eligible for browser delivery verification':'Retain the existing browser image')+'.** '+
      'Prism selected `'+decision.selected+'`. '+
      (decision.missing.length?'Unmet comparisons include '+decision.missing.map(a=>a.join(' / ')).join(', ')+'. ':'')+
      'The [Console receipt](equivalence.json) binds the decision to `'+seal+'`.',
    '## Request latency',
    'Each Chromium launch uses the real local checkpoint, '+combined.workers+' workers and a fresh context. The prompt trial covers 48 uncached positions and one generated token. The generation trial uses one uncached position and eight generated tokens. Both image orders run in each block. The [first commitment](protocol.json) precedes a reversal of workload order. The same [Desktop pricing expression](../../tools/column-domain/settle.mjs) and [admission dependencies](../../tools/column-domain/resolve.mjs) apply to each block. Promotion requires an improvement and no regressions in both the independent and combined comparisons.',
    table(['Stage','Task','Clock','Pairs','Release s','Candidate s'],timing),
    'Elapsed time covers inference. Wall time includes startup and teardown. Intervals below retain every run. Host pressure includes other processes and can overlap inference and other stalls. The experiment excludes downloading the public checkpoint and rendering UI.',
    table(['Task','Image','Min inference s','Max inference s','Mean CPU pressure µs','Mean memory pressure µs','Mean I/O pressure µs'],pressure),
    'The [serialized reader](../../tools/leaf-join/observe.mjs) measures intervals through each final payload arrival. The remaining inference time includes calculation and other waits. Reading, digest computation and preparation can overlap. Their durations cannot be added to the elapsed intervals.',
    table(['Task','Image','Ready s','Through payloads s','Remaining inference s','Other launch s'],intervals),
    '## Work, occupancy and ownership',
    'Means across launches are rounded to the nearest unit. Peak columns take the largest observation. Reader traffic counts logical checkpoint bytes. Repeated bytes refer to the same request. Transport wait is already inside elapsed time. Runtime peaks exclude unmanaged browser allocations.',
    table(['Task','Image','Logical MACs','Reader B','Repeated B','Transport wait µs','Peak transport B','Peak runtime B'],costs),
    table(['Task','Image','Prepared','Shared','Acquired','Early B','Advance proofs','Demand proofs','Proof returns B'],traffic),
    table(['Task','Image','First expert read B','Repeat resident B','Repeat read B','Repeat verification B'],movement),
    '## Physical lifetime',
    'Prism derives a [borrow](../../prism/obligations/loan.mjs) when a prepared value comes entirely from immutable input, stays local to one traversal and ends with the last use in that traversal. The [browser binding](../../tools/loan/lower.mjs) retains the checked read at its original block coordinate. The read-only borrow covers the whole column loop, including the final partial strip. The integer terms, scale, ordered reduction, single-column path and publication boundary retain their definitions.',
    table(['Entry','Control stack B','Candidate stack B','Control copies','Candidate copies'],
      sites.before.map((s,i)=>[s.symbol,s.frame,sites.after[i].frame,s.copies.length,sites.after[i].copies.length])),
    'A separate [instrumented copy](witness.json) of the control counted '+fmt(oracle.copied)+' bytes copied by these two entries across '+fmt(oracle.cases)+' checkpoint fixtures. Each completed copy transferred '+fmt(sites.unit)+' bytes. The timed modules contain no witness instrumentation. The [linked candidate](compact.wat) writes the finite groups directly and has no additional bulk initialization. The original array constructor still produced a copy when borrowed. Filling a separate array first also added a clear. The compiler checks for both effects. Vector loads, stores and activation-dependent products remain. The frame sizes measure private WASM stack requirements per call. They cannot establish physical DRAM traffic or JIT spill volume.',
    table(['Fixture','Cases','Candidate faster','Control ms','Candidate ms'],isolated),
    'Each case uses a checkpoint leaf at one column count. The last two columns sum the two-pass mean execution times for each case. The fixture distribution differs from a real request. Only the complete launches govern promotion.',
    '## Disclosed work',
    table(['Task','Phase','Shared blocks','Shared products','Control copy B at this demand'],work),
    'The separate diagnostic counts the candidate’s visits by width. The last column estimates the original copy volume over those same visits. It is a conditional volume estimate. The running provider can choose different representations across launches. Calibration exercises the compact representation independently from ordinary dispatch. The logical checkpoint demand is unchanged by the local borrow.',
    '## Correctness and reproduction',
    'The linked modules matched '+fmt(combined.scores)+' output positions by bits against the ordered reference. For each of single and shared execution, '+fmt(limits.accepted)+' finite scale cases matched and '+fmt(limits.rejected)+' representative nonfinite cases trapped before publication.',
    'Run `node tools/loan/report.mjs prism/loan` to verify the receipts and regenerate this comparison. The complete experiment uses `bash tools/loan/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` with the pinned compiler environment, checkpoint, Chromium dependencies, host pressure counters and Prism Console access.'
  ].join('\n\n')+'\n';
}
if(import.meta.main)process.stdout.write(report(process.argv[2]));
