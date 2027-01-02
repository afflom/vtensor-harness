import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {select} from '../column-domain/settle.mjs';
import {decide,replay} from './verify.mjs';

const seconds=t=>(t/1000).toFixed(3);
const format=n=>n.toLocaleString('en-US',{maximumFractionDigits:1});
const table=(head,rows)=>[head,head.map(()=>'---'),...rows].map(r=>'| '+r.join(' | ')+' |').join('\n');
export function report(dir){
  const seal=replay(dir);
  const summary=JSON.parse(readFileSync(join(dir,'summary.json')));
  const {numerics:n,initial,independent,exposure}=summary;
  const {gate,checks,selected}=decide(summary);
  const stages={initial:select(initial).observations,independent:checks.independent,combined:checks.combined};
  const timings=Object.entries(stages).flatMap(([phase,rows])=>rows.map(r=>
    [phase,r.workload,r.clock,r.pairs,seconds(r.control),seconds(r.candidate)]));
  const footprint=[],visits=[];
  for(const [key,rows] of Object.entries(initial)){
    for(const name of ['control','candidate']){
      const all=[...rows,...independent[key]].filter(r=>r.candidate===(name==='candidate'));
      const mean=k=>format(all.reduce((s,r)=>s+r[k],0)/all.length);
      const peak=k=>format(Math.max(...all.map(r=>r[k])));
      footprint.push([key,name,mean('sourceBytes'),mean('logicalMacs'),peak('runtimePeakBytes'),peak('transportPeakBytes')]);
      const r=exposure.workloads[key][name];
      visits.push([key,name,...[r.sharedBlocks,r.sharedProducts,r.executedProducts,r.calibrationReplay].map(format)]);
    }
  }
  const isolated=Object.entries(n.byGeometry).map(([key,r])=>[key,...r.sums.map(format),r.faster+' / '+r.widths]);
  return [
    '# Browser execution of shared coefficient groups',
    '**'+(gate.eligible?'Eligible for delivery checks':'Retain the release')+'.** Prism selected `'+selected+'`. '+
      'The [decision inputs](summary.json) reproduce the independent and combined comparisons and every omission of a matched pair.',
    '## Complete requests',
    table(['Block','Workload','Clock','Pairs','Release s','Candidate s'],timings),
    'Each Chromium launch uses a fresh worker with the local checkpoint. The inference clock excludes startup. The wall clock includes startup and teardown. These probes exclude UI rendering and downloads. The [first receipt](protocol.json) binds the original observations before the workloads reverse order.',
    table(['Workload','Image','Mean reader B','Logical MACs','Peak runtime B','Peak transport B'],footprint),
    'Reader volume counts requests to the checkpoint. Disk traffic can differ. Provider occupancy counters can overlap and exclude browser internals.',
    '## Execution coverage',
    table(['Workload','Image','Shared compact blocks','Shared compact MACs','Executed products','Calibration replay'],visits),
    'The instrumented worker runs separately from the timing trials. The release column uses the [prior diagnostic](../linear-use/selection.json). The planner can choose a different route on each run. The new lowering applies only to shared compact blocks.',
    '## Linked arithmetic',
    'The [typed graph](../obligations/zip.mjs) prepares each signed coefficient group once. The [lowering](../../tools/zip/lower.mjs) pairs its named slot with the corresponding activation slice and threads the accumulator through every group. Group count comes from the admitted codec. Strip width and singleton handling remain unchanged.',
    'Both codecs lost the full-vector reloads, stores and block copy in the linked WASM. Coefficient widening precedes the shared column loop. Activations still load inside it. WASM locals can spill to the native stack.',
    format(n.scores)+' output values matched the reference. Each scale suite checked '+format(n.limits.accepted)+' finite cases and '+n.limits.rejected+' nonfinite boundary cases.',
    table(['Codec / width / rows','Release ms','Candidate ms','Faster widths'],isolated),
    'These totals include both measured passes for every shared width on each checkpoint fixture. They do not set the deployment policy.',
    '## Reproduction',
    'Run `node tools/zip/report.mjs prism/zip` to check both receipts and reproduce the tables. The final [Console receipt](equivalence.json) binds the decision to the compiler and measurements through [its graph](graph.json). Seal '+seal+'.',
    'Run `bash tools/zip/qualify.sh "$WLLAMA" "$EMPTY_WORK"` with the prepared browser sources, pinned checkpoint, build dependencies and Prism Console access to repeat the full qualification. The raw traces stay in the work directory. Only the closed graph and content addresses go to Console.'
  ].join('\n\n')+'\n';
}
if(import.meta.main)process.stdout.write(report(process.argv[2]));
