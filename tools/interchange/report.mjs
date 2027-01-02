import {verify} from './verify.mjs';
import {read,tasks} from '../residual/compare.mjs';
import {stalls} from '../residual/pressure.mjs';
const table=(fields,rows)=>[fields,fields.map(()=>'---'),...rows].map(r=>'| '+r.join(' | ')+' |').join('\n');
const fmt=x=>x.toLocaleString('en-US');
const secs=x=>(x/1000).toFixed(3);
const average=(rows,f)=>fmt(Math.round(rows.reduce((a,r)=>a+f(r),0)/rows.length));
export function report(dir){
  const seal=verify(dir);
  const {selection,decision,limits,sites,clocks,oracle,withheld,work:visits}=read(dir,'selection');
  const {combined}=selection;
  const {plan}=read(dir,'loan');
  const last=plan.prices[plan.capacity-1],next=plan.prices[plan.capacity];
  const cases=read(dir,'rows').observations;
  const isolated=['single','streamed','resident'].map(name=>{
    const group=cases.filter(r=>(r.columns===1?'single':r.columns<=plan.capacity?'streamed':'resident')===name);
    const totals=group.map(({times})=>times.map(pair=>pair.reduce((a,b)=>a+b,0)/pair.length));
    return [name,group.length,totals.filter(([a,b])=>b<a).length,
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
      work.push([k,phase,fmt(row.blocks),fmt(row.products),fmt(row.streamed),fmt(row.streamedProducts),fmt(row.copyBytes),fmt(row.avoided)]);
    }
  }
  return [
    '# Sharing IQ3 groups across browser activation columns',
    '**'+(decision.eligible?'Eligible for browser delivery verification':'Retain the existing browser image')+'.** '+
      'Prism selected `'+decision.selected+'`. '+
      (decision.missing.length?'Unmet comparisons include '+decision.missing.map(a=>a.join(' / ')).join(', ')+'. ':'')+
      'The [Console receipt](equivalence.json) binds the decision to `'+seal+'`.',
    '## Column and group order',
    'Both schedules prepare each signed coefficient group once per block visit. The control first stores all groups, then consumes them column by column. The [browser compiler](../../tools/interchange/lower.mjs) can instead keep one group live, apply it to all columns and advance each private integer sum. It retains the checked block read, per-column SIMD expressions, horizontal reduction, scales, float order and publication checks.',
    'The [typed relation](../../prism/obligations/interchange.mjs) compares live coefficient and partial-sum payloads. One group occupies '+plan.group+' B. A column sum occupies '+plan.partial+' B. At '+plan.capacity+' columns this totals '+last.streamed+' B. At '+(plan.capacity+1)+' it totals '+next.streamed+' B, compared with '+last.resident+' B for the groups together. Equal or larger footprints retain the complete group array. No column is dropped or split to force this choice. One column keeps its existing direct expression.',
    'The live data comparison excludes stack reservation, loop overhead and access order. Only measured end-to-end outcomes authorize delivery.',
    '## Request latency',
    'Each Chromium launch uses the real local checkpoint, '+combined.workers+' workers and a fresh context. The prompt trial covers 48 uncached positions and one generated token. The generation trial uses one uncached position and eight generated tokens. Both image orders run in each block. The [first commitment](protocol.json) precedes a reversal of workload order. The same [Desktop pricing expression](../../tools/column-domain/settle.mjs) and [admission dependencies](../../tools/column-domain/resolve.mjs) apply to each block. Promotion requires an improvement and no regressions in both the independent and combined comparisons.',
    table(['Stage','Task','Clock','Pairs','Release s','Candidate s'],timing),
    'Elapsed time covers inference. Wall time includes startup and teardown. Intervals below retain every run. Host pressure includes other processes and can overlap inference and other stalls. The experiment excludes downloading the public checkpoint and rendering UI.',
    table(['Task','Image','Min inference s','Max inference s','Mean CPU pressure µs','Mean memory pressure µs','Mean I/O pressure µs'],pressure),
    'The [serialized reader](../../tools/leaf-join/observe.mjs) measures intervals through each final payload arrival. The remaining inference time includes calculation and other waits. Reading, digest computation and preparation can overlap. Their durations cannot be added to the elapsed intervals.',
    table(['Task','Image','Ready s','Through payloads s','Remaining inference s','Other launch s'],intervals),
    '## Sensitivity to host conditions',
    'Each row below omits one adjacent pair and recomputes the remaining means. A negative difference favors the candidate. The release decision above retains every launch and independently checks the reversed block. No omitted-pair result controls admission.',
    table(['Task','Omitted pair','Inference difference ms','Wall difference ms'],tasks.flatMap(k=>
      withheld[k].map((trial,i)=>[k,i+1,...['elapsedMs','wallMs'].map(clock=>{
        const {control,candidate}=trial.find(t=>t.clock===clock);
        return (candidate-control).toFixed(1);
      })]))),
    '## Work, occupancy and ownership',
    'Means across launches are rounded to the nearest unit. Peak columns take the largest observation. Reader traffic counts logical checkpoint bytes. Repeated bytes refer to the same request. Transport wait is already inside elapsed time. Runtime peaks exclude unmanaged browser allocations.',
    table(['Task','Image','Logical MACs','Reader B','Repeated B','Transport wait µs','Peak transport B','Peak runtime B'],costs),
    table(['Task','Image','Prepared','Shared','Acquired','Early B','Advance proofs','Demand proofs','Proof returns B'],traffic),
    table(['Task','Image','First expert read B','Repeat resident B','Repeat read B','Repeat verification B'],movement),
    '## Physical lifetime',
    'The [linked functions](compact.wat) still contain the array path for large visits. The stack frame is charged for the linked function regardless of branch. Static copy sites and the volume of executed copies are separate observations.',
    table(['Entry','Control stack B','Candidate stack B','Control copies','Candidate copies'],
      sites.before.map((s,i)=>[s.symbol,s.frame,sites.after[i].frame,s.copies.length,sites.after[i].copies.length])),
    'The [control](witness.json) and [candidate](target-witness.json) counters each witnessed '+fmt(oracle.control.operations)+' group dot instructions over '+fmt(oracle.control.cases)+' fixtures. The completed bulk copies inside the two compact entries moved '+fmt(oracle.control.copied)+' B and '+fmt(oracle.candidate.copied)+' B respectively. Timed runs contain no instrumentation. This counter excludes scalar loads and stores, private accumulators, JIT spills and cache behavior.',
    table(['Fixture','Cases','Candidate faster','Control ms','Candidate ms'],isolated),
    'Each case uses a checkpoint leaf at one column count. The last two columns sum the two-pass mean execution times for each case. The fixture distribution differs from a real request. Only the complete launches govern promotion.',
    '## Disclosed work',
    table(['Task','Phase','Shared blocks','Shared products','Streamed blocks','Streamed products','Remaining copy B','Avoided copy B'],work),
    'A separate diagnostic observes the candidate’s compact and calibration visits by width. The byte columns apply the linked copy law to these same visits. They estimate local array traffic only. Actual dispatches can change with measured execution costs. Verification, checkpoint reads and numerical products remain separate obligations.',
    '## Correctness and reproduction',
    'The linked modules matched '+fmt(combined.scores)+' output positions by bits against the ordered reference. For each of single and shared execution, '+fmt(limits.accepted)+' finite scale cases matched and '+fmt(limits.rejected)+' representative nonfinite cases trapped before publication.',
    'Run `node tools/interchange/report.mjs prism/interchange` to verify the receipts and regenerate this comparison. The complete experiment uses `bash tools/interchange/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` with the pinned compiler environment, checkpoint, Chromium dependencies, host pressure counters and Prism Console access.'
  ].join('\n\n')+'\n';
}
if(import.meta.main)process.stdout.write(report(process.argv[2]));
