import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {verify} from './verify.mjs';
import {geometry} from '../grid-index/verify.mjs';
const fmt=n=>n.toLocaleString('en-US');
const table=(fields,rows)=>[fields,fields.map(()=>'---'),...rows].map(r=>'| '+r.join(' | ')+' |').join('\n');

export function report(dir){
  const seal=verify(dir);
  const read=k=>JSON.parse(readFileSync(join(dir,k+'.json')));
  const {selection,decision,limits,observed}=read('selection');
  const {linear}=read('projection');
  const {combined}=selection;
  const timings=['initial','independent','combined'].flatMap(stage=>selection[stage].observations.map(
    ({workload,clock,pairs,control,candidate})=>[stage,workload,clock,pairs,(control/1000).toFixed(3),(candidate/1000).toFixed(3)]));
  const resources=[],activity=[];
  for(const task of Object.keys(observed)){
    const rows=[...read(task),...read('confirmation/'+task)];
    for(const mode of ['control','candidate']){
      const runs=rows.filter(r=>r.module===combined[mode]);
      const mean=f=>fmt(Math.round(runs.reduce((s,r)=>s+f(r),0)/runs.length));
      const peak=k=>fmt(Math.max(...runs.map(r=>r[k])));
      resources.push([task,mode,mean(r=>r.sourceBytes),mean(r=>r.withinReadBytes),mean(r=>r.rowProofReads),
        mean(r=>r.pins.transportWaitMicros),peak('transportPeakBytes'),peak('runtimePeakBytes')]);
    }
    const {pins}=read('exposure-'+task);
    const {linearBlocks,sharedBlocks,totals,demand}=observed[task];
    activity.push([task,...[pins.transportProducts,pins.transportColumns,pins.routeMacs,linearBlocks,sharedBlocks,
      totals.products.linear,totals.products.shared,demand.tiles.publish.products,demand.tiles.borrow.products,demand.replayedProducts].map(fmt)]);
  }
  const single=geometry(read('rows')).map(({suffix,width,rows,prices})=>
    [suffix,width,rows,...['control','candidate'].map(k=>prices[0][k].toFixed(3))]);
  return [
    '# Browser single-use operands',
    '**'+(decision.eligible?'Eligible for delivery checks':'Retain the deployed image')+'.** '+
    'Prism selected `'+decision.selected+'`. '+
    (decision.missing.length?'Missing comparisons include '+decision.missing.map(x=>x.join(' / ')).join(', ')+'. ':'')+
    'The [Console receipt](equivalence.json) binds this decision to `'+seal+'`.',
    '## How the representation changes',
    'The [operand compiler](../obligations/linear.mjs) checks the axes omitted by an immutable weight against the private output coordinates. '+
    'The [Console program](emission.json) resolves that difference. A joint domain has a single use exactly when each omitted extent is one. '+
    'The [lowering](../../tools/linear-use/lower.mjs) then borrows the encoded block and passes each decoded group directly to its only consumer. '+
    'Multiple columns still reuse a prepared block. This choice is local to each compact invocation and independent of the request type.',
    'The source expression keeps one group in scope at a time instead of '+fmt(linear.groups)+
    ' groups. The group producer, signed SIMD operations, ordered integer reduction, floating scale, ordered block fold and rejection checks retain their source definitions. '+
    'The [linked functions](compact.wat) contain a SIMD dot in each single-column arm. The only store in each arm publishes the final float. The shared paths retain vector stores and a block copy. These [instruction counts](instructions.json) do not measure JIT spills, physical cache misses or dynamic bytes saved.',
    '## Numerical evidence',
    'The linked [row comparison](rows.json) matched '+fmt(combined.scores)+' output values by bits. '+
    'The separate [scale test](scales.json) compared '+fmt(limits.accepted)+' finite binary16 cases on the first block of each sampled geometry. '+
    fmt(limits.rejected)+' representative nonfinite cases trapped before output publication. These checks do not exhaust all operand combinations.',
    table(['Grid','Width','Rows','Single column control ms','Single column candidate ms'],single),
    'These times average two isolated compact row passes on each checkpoint fixture. The release decision uses complete Chromium requests.',
    '## Actual compact execution',
    'The [prompt](exposure-prefill.json) and [generation](exposure-generation.json) observers count compact work outside calibration. '+
    'The block columns count coefficient blocks. A shared block can serve several column products. Logical products also include other programs. Calibration repeats are reported separately in product-equivalents.',
    table(['Workload','Routed products','Columns','Logical MACs','Single-use blocks','Shared blocks','Single-use MACs','Shared MACs','Rank publish MACs','Rank borrow MACs','Extra calibration MACs'],activity),
    '## Complete execution',
    'The [protocol](protocol.json) binds the initial comparison before reversing workload order. Fresh Chromium processes with '+combined.workers+
    ' workers used the local checkpoint. Both image orders are represented. Wall time includes launch and teardown. The diagnostic clocks have no vote.',
    table(['Stage','Workload','Clock','Pairs','Control s','Candidate s'],timings),
    table(['Workload','Image','Mean reader B','Mean repeated B','Mean proof reads B','Mean transport wait µs','Peak transport B','Peak runtime B'],resources),
    'Transport wait is nested in inference. Reader volume measures checkpoint traffic, independent of disk caching. Runtime occupancy excludes unmanaged browser allocations. The trials exclude model download and rendering.',
    '## Reproduce',
    'Run `node tools/linear-use/report.mjs prism/linear-use` or `node --test test/browser-linear-use.test.mjs`. '+
    'With the pinned browser environment, checkpoint and Console access, run `bash tools/linear-use/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH`.'
  ].join('\n\n')+'\n';
}
if(import.meta.main)process.stdout.write(report(process.argv[2]));
