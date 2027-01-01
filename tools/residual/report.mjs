import {verify} from './verify.mjs';
import {read,tasks} from './compare.mjs';
import {stalls} from './pressure.mjs';
import {geometry} from '../grid-index/verify.mjs';

const table=(fields,rows)=>[fields,fields.map(()=>'---'),...rows].map(r=>'| '+r.join(' | ')+' |').join('\n');
const fmt=n=>n.toLocaleString('en-US');
const ms=t=>(t/1000).toFixed(3);
const mean=(xs,f)=>xs.reduce((v,x)=>v+f(x),0)/xs.length;
const span=xs=>[Math.min(...xs),Math.max(...xs)].map(ms).join(' – ');

export function report(dir){
  const seal=verify(dir);
  const {decision,selection,limits,widths,activity,observed,reach}=read(dir,'selection');
  const {combined}=selection;
  const proof=read(dir,'residual');
  const {words,lanes}=proof;
  const body=['initial','independent','combined'].flatMap(stage=>selection[stage].observations.map(
    ({workload,clock,pairs,control,candidate})=>[stage,workload,clock,pairs,ms(control),ms(candidate)]));
  const shape=geometry(read(dir,'rows')).map(({suffix,width,rows,prices})=>{
    const shared=prices.filter(p=>p.columns>1);
    return [suffix,width,rows,shared.length,shared.filter(p=>p.candidate<p.control).length];
  });
  const balance=[],bounds=[],work=[],residency=[],pressure=[],distribution=[];
  for(const task of tasks){
    const {total,other,phases}=reach[task];
    const {demand}=observed[task];
    balance.push([task,...[total-demand.replayedProducts,demand.replayedProducts,total,
      phases.compact.dependent,phases.calibration.dependent,other].map(fmt)]);
    for(const [phase,part] of Object.entries(phases)){
      bounds.push([task,phase,...[part.fold,part.expand,part.floor,part.fold-part.floor].map(fmt)]);
    }
    for(const [image,row] of Object.entries(activity[task])){
      work.push([task,image,...[row.blocks,row.dependent,row.fold,row.expand,row.fold-row.expand].map(fmt)]);
    }
    for(const [phase,bins] of Object.entries(widths[task])){
      const classes=new Map();
      for(const {columns,coefficients,products} of bins){
        const key=columns===1?'unchanged':columns*words<lanes?'more':columns*words===lanes?'equal':'fewer';
        const row=classes.get(key)??{products:0,coefficients:0,columns:[]};
        row.coefficients+=coefficients;row.products+=products;row.columns.push(columns);
        classes.set(key,row);
      }
      for(const [label,row] of classes)distribution.push([task,phase,label,row.columns.join(', '),
        fmt(row.coefficients/(lanes*proof.groups)),fmt(row.products)]);
    }
    const rows=[...read(dir,task),...read(dir,'confirmation/'+task)];
    for(const image of ['control','candidate']){
      const group=rows.filter(r=>r.module===combined[image]);
      const average=f=>fmt(Math.round(mean(group,f)));
      const peak=k=>fmt(Math.max(...group.map(r=>r[k])));
      residency.push([task,image,average(r=>r.sourceBytes),average(r=>r.withinReadBytes),
        average(r=>r.pins.routeMacs),average(r=>r.pins.transportWaitMicros),peak('transportPeakBytes'),peak('runtimePeakBytes')]);
      pressure.push([task,image,span(group.map(r=>r.elapsedMs)),span(group.map(r=>r.wallMs)),
        ...Object.keys(stalls(group[0])).map(k=>average(r=>stalls(r)[k]))]);
    }
  }
  return [
    '# Shared integer coefficients in the browser',
    '**'+(decision.eligible?'Eligible for delivery verification':'Retain the previous browser image')+'.** '+
    'Prism selected `'+decision.selected+'`. '+
    (decision.missing.length?'Unmet requirements include '+decision.missing.map(row=>row.join(' / ')).join(', ')+'. ':'')+
    'The [Console receipt](equivalence.json) binds the decision to `'+seal+'`.',
    '## Whole requests',
    'Each measurement uses fresh Chromium and the local checkpoint, with '+combined.workers+
    ' workers. Prompt processing uses 48 uncached positions and generates one token. Generation uses one uncached position and generates eight tokens. '+
    'Each block uses both image orders. The [initial commitment](protocol.json) precedes a second block with reversed workload order. The previously admitted gate checks the independent and combined means on both clocks.',
    table(['Stage','Request','Clock','Pairs','Control s','Candidate s'],body),
    'Elapsed time covers inference. Wall time includes startup and teardown. The following ranges retain all observations. '+
    'Mean stall intervals cover the entire machine, can overlap and include unrelated processes. They cannot establish causation or be subtracted from elapsed time.',
    table(['Request','Image','Inference range s','Wall range s','CPU pressure µs','Memory pressure µs','I/O pressure µs'],pressure),
    table(['Request','Image','Mean reader B','Mean repeated B','Mean logical MACs','Mean transport wait µs','Peak transport B','Peak runtime B'],residency),
    'Reader bytes are logical checkpoint traffic. Transport wait is inside inference. Runtime occupancy excludes unmanaged browser allocations. The comparisons exclude rendering and model download.',
    '## How much work changes',
    'The [compiler](../../tools/residual/lower.mjs) uses the [admission program](emission.json) and the [finite integer contraction](../obligations/finite.mjs) to bind the group factor to the signed coefficient. '+
    'A single consumer keeps the released borrowed view. Shared consumers use the existing scaled producer and consumer together. Each activation, ordered floating reduction and final normalization remains independent. '+
    'The prepared type grows from '+limits.originalBytes+' to '+limits.scaledBytes+' bytes per live shared block. Type size alone cannot establish physical reads, writes, JIT spills or cache pressure.',
    'A separate [prompt](exposure-prefill.json) and [generation](exposure-generation.json) trace distinguishes compact winners from calibration, direct execution and rank operations. '+
    'For each trace below, both formulas apply to that same trace’s shared compact winners. A positive difference means fewer scale multiplications. '+
    'Winner selection can differ between traces. The instrumentation contributes no timings to the decision.',
    table(['Request','Trace','Shared blocks','Activation products','Folded scale products','Prepared scale products','Difference'],work),
    'The [support program](../obligations/factor-cost.mjs) reconciles every routed product with the actual dispatch. The last three columns partition executed products. Calibration runs the compact program once per priced tile alongside the other alternatives. The new representation can change how its shared inputs are prepared. All activation products remain necessary under either representation.',
    table(['Request','Logical','Extra calibration','Executed','Shared winners','Shared calibration','Outside shared program'],balance),
    'For each observed width, Prism computes the smaller scale product count of the two legal representations before summing. This bounds the opportunity on the recorded shared visits. It assumes free selection and says nothing about transfer, occupancy or elapsed time. Single consumers retain their existing program.',
    table(['Request','Phase','Folded','Prepared','Width-wise minimum','Maximum avoided vs folded'],bounds),
    'Per group, folding multiplies '+words+' partials per column. Preparing multiplies '+lanes+' coefficients once. '+
    'The [typed support](../obligations/factor-cost.mjs) counts these operations independently of elapsed time. The following classes are derived observations only. The execution planner never treats their crossover as a latency threshold.',
    table(['Request','Phase','Scale products','Observed columns','Blocks','Activation products'],distribution),
    '## Numerical evidence',
    'The [linked oracle](rows.json) reproduced all '+fmt(combined.scores)+' outputs and matched every previous fixture digest. Each shared width below compares mean time over two row passes. Shapes are reported individually because their deployment frequencies differ.',
    table(['Grid','Input width','Rows','Shared widths','Candidate faster'],shape),
    'The [unit](scales.json) and [shared](shared.json) boundary checks each exercised '+fmt(limits.single.accepted)+' finite binary16 cases across the sampled geometries, checking every consumer. '+
    'Each rejected '+limits.single.rejected+' representative nonfinite cases before output publication. The [component test](layout.json) also checked '+fmt(limits.cases)+' generated inputs. These fixtures do not exhaust every possible activation.',
    '## Reproduce',
    'Run `node tools/residual/report.mjs prism/residual` or `node --test test/browser-residual.test.mjs`. '+
    'With the registered checkpoint, original browser toolchain, Linux pressure counters and Console access, run `bash tools/residual/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH`.'
  ].join('\n\n')+'\n';
}
if(import.meta.main)process.stdout.write(report(process.argv[2]));
