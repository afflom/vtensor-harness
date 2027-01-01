import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {verify} from './verify.mjs';
const table=(cols,rows)=>[cols,cols.map(()=>'---'),...rows].map(row=>'| '+row.join(' | ')+' |').join('\n');
const sec=n=>(n/1000).toFixed(3);
const fmt=n=>n.toLocaleString('en-US');

export async function report(dir){
  const seal=await verify(dir);
  const read=key=>JSON.parse(readFileSync(join(dir,key+'.json')));
  const {observations,authority:admission,selected,promote,gate,robust,sensitivity,opportunity}=read('selection');
  const {activation}=read('lifecycle');
  const times=observations.map(({workload,clock,pairs,control,candidate})=>{
    const shifts=sensitivity[workload].omitOne[clock==='elapsedMs'?'inferenceMs':clock];
    return [workload,clock,pairs,sec(control),sec(candidate),sec(candidate-control),
      sec(Math.min(...shifts))+' to '+sec(Math.max(...shifts))];
  });
  const previous=JSON.parse(readFileSync('prism/cut-price/selection.json')).admission.coverage;
  const coverage=Object.entries(admission.coverage).map(([key,c])=>
    [key,fmt(previous[key].priced)+'/'+fmt(previous[key].joins),fmt(c.joins),fmt(c.observing),fmt(c.priced),fmt(opportunity.estimates[key].reduce((n,x)=>n+x.unspent,0))]);
  const resources=[];
  for(const task of Object.keys(admission.coverage)){
    for(const id of ['control','candidate']){
      const rows=read(task).filter(r=>r.worker.workerSha256===read('selection')[id]);
      const mean=f=>fmt(Math.round(rows.reduce((n,r)=>n+f(r),0)/rows.length));
      const max=f=>fmt(Math.max(...rows.map(f)));
      resources.push([task,id,mean(r=>r.sourceBytes),mean(r=>r.firstReadBytes),mean(r=>r.withinReadBytes+r.crossReadBytes),mean(r=>r.pins.routeMacs),mean(r=>r.pins.transportColumns),
        mean(r=>r.pins.concurrentProofJobs),mean(r=>r.pins.transportWaitMicros),max(r=>r.transportPeakBytes),max(r=>r.runtimePeakBytes)]);
    }
  }
  const stream=read('stream');
  const load=Object.keys(admission.coverage).flatMap(task=>read(task).flatMap(r=>[r.before.load[0],r.after.load[0]]));
  const range=Math.min(...load).toFixed(2)+' to '+Math.max(...load).toFixed(2);
  return [
    '# Browser pricing by executable work',
    '**'+(promote?'Admit the measured worker':'Keep the published worker')+'.** Prism selected `'+selected+'`. The [Console receipt](equivalence.json) has address `'+seal+'`.',
    '## Which evidence can travel?',
    'The [earlier experiment](../../work/vtensor-harness/prism/cut-price/README.md) collected observations separately for each ordered vector of activation counts. The [new compiler](../../work/vtensor-harness/prism/obligations/visits.mjs) derives a set of work counts from the current projection layout and the [Console emission](emission.json). It counts single and shared encoded strips, publication strips and borrow strips, and private applications using a new or existing rank. Only the first strip of a new representation publishes. The compiler derives the strip width from the admitted workspace. The independent [checker](../../work/vtensor-harness/tools/visit-price/observe.mjs) traverses each residual width in each descriptor mode.',
    'These counts describe the projection demand before worker partitioning and calibration. The price key also retains the number of operands and columns, geometry, route relationship, transport capacity, proof demand and lane availability. Pointer pairs supply mode flags during dispatch and never enter the price history. A changed grant still requires authorization. Neither operand identity nor numerical ordering changes. Only a completed, matching join updates the measured duration.',
    'For example, two encoded operands serving two and four columns can contribute timing evidence to two operands serving three columns each. Both request two shared visits and six applications. One and five columns instead require a single-use visit and a shared visit. Equal counts do not prove equal latency. Scheduling, worker contention and individual row costs can still differ.',
    table(['Candidate workload','Earlier priced / total','New total','Learning a price','Using measured prices','Minimum fills without later comparison'],coverage),
    'Each row counts decisions across fresh launches. An earlier measurement can participate only after all eligible plans for that key have observations. The historical counts are context. The timed comparison below used the deployed control on the same host as the candidate.',
    'The [learning bound](../../work/vtensor-harness/prism/obligations/learning.mjs) treats each fresh worker separately. The number K of keys that benefited cannot exceed either the number of comparisons or the observation count of any method required for every comparison. For a method with M observations, at most min(M, K) first observations can belong to those keys. Subtracting the sum of those maxima from the minimum number of first observations gives a lower bound, clamped at zero. It measures opportunities during this request. The work still served a real consumer and may inform a subsequent request. No duration can be inferred from the count.',
    'The unchanged [timing and coverage checks](../../work/vtensor-harness/prism/cut-price/settlement.mjs) remain necessary. The full timing comparison '+(gate.eligible?'passed':'failed')+'. The [Prism decision](selection.json) also checks the comparison after withholding each adjacent pair in turn. That test '+(robust.eligible?'passed':'failed')+'. Outstanding claims are '+(admission.missing.join(', ')||'none')+'.',
    '## Fresh browser costs',
    table(['Workload','Clock','Pairs','Control s','Candidate s','Change s','Change omitting one pair s'],times),
    'Changes are candidate minus control. One-minute system load at the launch boundaries ranged from '+range+'. These snapshots describe competing activity. No readings were discarded or used to adjust the clocks. The omission range is a sensitivity check.',
    table(['Workload','Worker','Reader B','First operand B','Re-read operand B','Logical routed MACs','Columns','Early proof jobs','Transport wait µs','Max transport B','Max runtime B'],resources),
    'Each [generation](generation.json) and [prompt](prefill.json) launch used '+activation.workers+' workers, a fresh Chromium context and the local checkpoint. Timing includes the request alone and the entire launch separately. Each workload reverses worker order and runs in both workload orders. The [selection](selection.json) retains paired differences and sensitivity to omitting each pair. Load and file caches vary. Mean reader traffic measures API requests and includes row proof data alongside first and repeated operand reads. Peak provider accounting excludes browser internals. Transport waits overlap other work and cannot be added to elapsed time. Logical products do not count SIMD instructions.',
    'The [lifecycle](lifecycle.json) checks scores, operand order, continuation and replay. The [withdrawal](withdraw.json) checks cancellation and survivor scores. On the separate [coding stream](stream.json), first content arrived after '+sec(stream.firstMs)+' s and the answer finished after '+sec(stream.totalMs)+' s following activation. The arithmetic WASM stayed identical. These fixtures exclude public discovery and download.',
    'Reproduce with `bash tools/visit-price/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` from the measured checkout. The [verifier](../../work/vtensor-harness/tools/visit-price/verify.mjs) checks the worker selected for delivery against the site. Check the public compiler and receipt with `node --test test/browser-visit-price*.test.mjs`.'
  ].join('\n\n');
}
if(import.meta.main)console.log(await report(process.argv[2]));
