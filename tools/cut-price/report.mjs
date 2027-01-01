import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {verify} from './verify.mjs';
const table=(cols,rows)=>[cols,cols.map(()=>'---'),...rows].map(row=>'| '+row.join(' | ')+' |').join('\n');
const sec=n=>(n/1000).toFixed(3);
const fmt=n=>n.toLocaleString('en-US');

export async function report(dir){
  const seal=await verify(dir);
  const read=key=>JSON.parse(readFileSync(join(dir,key+'.json')));
  const {observations,admission,selected,promote,gate}=read('selection');
  const {activation}=read('lifecycle');
  const times=observations.map(({workload,clock,pairs,control,candidate})=>
    [workload,clock,pairs,sec(control),sec(candidate),sec(candidate-control)]);
  const coverage=Object.entries(admission.coverage).map(([key,c])=>
    [key,fmt(c.joins),fmt(c.observing),fmt(c.priced)]);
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
  return [
    '# Can an observed browser request use its own measurements?',
    '**'+(promote?'Admit the measured worker':'Keep the published worker')+'.** Prism selected `'+selected+'`. The [verified flow](equivalence.json) has address `'+seal+'`.',
    '## Evidence for a decision',
    'The [Console emission](emission.json) supplies set difference for the [operand graph](../../tools/critical/lower.mjs). The [compiler](../../prism/obligations/cuts.mjs) derives the preparation steps whose inputs are already available. The browser can defer acquisition, acquire before the join, or also begin checking unresolved bytes on eligible ports. Verification and publication remain separate. No reader can acquire the new numerical view before every required proof settles and the old readers drain.',
    'The [grant expression](../../tools/cut-price/grant.mjs) uses the shared Prism support compiler. An advance proof occupies a free proof port. The next projection also needs spare processor capacity and its own source grant. A new relationship, ordered column shape or effective concurrency changes the price scope. Observations stay with the provider. No synthetic inputs are executed.',
    table(['Candidate workload','Completed joins','Learning a missing price','Using measured prices'],coverage),
    'The last two columns partition completed joins across fresh launches. The planner samples the largest eligible advance set first. A fully priced decision requires a later matching demand after each eligible alternative has been measured. A missing price remains unknown. The counts do not identify the cause of every miss or establish that two different shapes cost the same.',
    'The [Desktop proof compiler](../obligations/resolution.mjs) checks [latency](selection.json) separately from evidence that each active workload exercised a priced choice. The latter check was added after observing the first block. The unchanged two-clock test '+(gate.eligible?'passed':'failed')+'. Outstanding claims are '+(admission.missing.join(', ')||'none')+'.',
    '## Fresh browser costs',
    table(['Workload','Clock','Pairs','Control s','Candidate s','Change s'],times),
    table(['Workload','Worker','Reader B','First operand B','Re-read operand B','Logical routed MACs','Columns','Early proof jobs','Transport wait µs','Max transport B','Max runtime B'],resources),
    'Each [generation](generation.json) and [prompt](prefill.json) launch used '+activation.workers+' workers, a fresh Chromium context and the local checkpoint. Timing includes the request alone and the entire launch separately. Each workload reverses worker order and runs in both workload orders. The [selection](selection.json) retains paired differences and sensitivity to omitting each pair. Load and file caches vary. Mean reader traffic measures API requests and includes row proof data alongside first and repeated operand reads. Peak provider accounting excludes browser internals. Transport waits overlap other work and cannot be added to elapsed time. Logical products do not count SIMD instructions.',
    'The [lifecycle](lifecycle.json) checks scores, operand order, continuation and replay. The [withdrawal](withdraw.json) checks cancellation and survivor scores. On the separate [coding stream](stream.json), first content arrived after '+sec(stream.firstMs)+' s and the answer finished after '+sec(stream.totalMs)+' s following activation. The arithmetic WASM stayed identical. These fixtures exclude public discovery and download.',
    'Reproduce with `bash tools/cut-price/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` from the measured checkout. The [verifier](../../tools/cut-price/verify.mjs) checks the worker selected for delivery against the site. Replay the archived comparison with `node --test test/browser-cut-price*.test.mjs`.'
  ].join('\n\n');
}
if(import.meta.main)console.log(await report(process.argv[2]));
