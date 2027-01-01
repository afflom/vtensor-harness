import {verify} from './verify.mjs';
import {read,tasks} from '../residual/compare.mjs';
import {stalls} from '../residual/pressure.mjs';
const table=(fields,rows)=>[fields,fields.map(()=>'---'),...rows].map(r=>'| '+r.join(' | ')+' |').join('\n');
const fmt=x=>x.toLocaleString('en-US');
const secs=x=>(x/1000).toFixed(3);
const average=(rows,f)=>fmt(Math.round(rows.reduce((a,r)=>a+f(r),0)/rows.length));
export function report(dir){
  const seal=verify(dir);
  const {selection,decision,limits,sites,observed,summary,comparison,activity}=read(dir,'selection');
  const {combined}=selection;
  const {layout,groups,lanes}=read(dir,'layout');
  const timing=['initial','independent','combined'].flatMap(stage=>selection[stage].observations.map(
    r=>[stage,r.workload,r.clock,r.pairs,secs(r.control),secs(r.candidate)]));
  const costs=[],pressure=[],traffic=[],work=[],cases=[];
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
      const times=rows.map(r=>r.elapsedMs);
      pressure.push([k,image,secs(Math.min(...times)),secs(Math.max(...times)),
        ...['cpu','memory','io'].map(key=>mean(r=>stalls(r)[key]))]);
    }
    const {publication,borrow,served,calibration}=activity[k];
    const {executedProducts}=observed[k].demand;
    work.push([k,...[publication,borrow,served.activationShuffles,served.publicationGroups,
      calibration.activationShuffles,calibration.publicationGroups,executedProducts].map(fmt)]);
  }
  for(const [op,groups] of Object.entries(summary))for(const [kind,row] of Object.entries(groups))
    cases.push([op,kind,row.cases,row.wins]);
  return [
    '# Signed ranks and activation order',
    '**'+(decision.eligible?'Eligible for browser delivery verification':'Retain the existing browser image')+'.** '+
      'Prism selected `'+decision.selected+'`. '+
      (decision.missing.length?'Unmet comparisons include '+decision.missing.map(a=>a.join(' / ')).join(', ')+'. ':'')+
      'The [Console receipt](equivalence.json) binds the decision to `'+seal+'`.',
    '## Request latency',
    'Each Chromium launch uses the real local checkpoint, '+combined.workers+' workers and a fresh context. The prompt trial covers 48 uncached positions and one generated token. The generation trial uses one uncached position and eight generated tokens. Both image orders run in each block. The [first commitment](protocol.json) precedes a reversal of workload order. The same [Desktop pricing expression](../../tools/column-domain/settle.mjs) and [admission dependencies](../../tools/column-domain/resolve.mjs) apply to each block. Promotion requires an improvement and no regressions in both the independent and combined comparisons.',
    table(['Stage','Task','Clock','Pairs','Release s','Candidate s'],timing),
    'Elapsed time covers inference. Wall time includes startup and teardown. Intervals below retain every run. Host pressure includes other processes and can overlap inference and other stalls. The experiment excludes downloading the public checkpoint and rendering UI.',
    table(['Task','Image','Min inference s','Max inference s','Mean CPU pressure µs','Mean memory pressure µs','Mean I/O pressure µs'],pressure),
    '## Work, occupancy and ownership',
    'Means across launches are rounded to the nearest unit. Peak columns take the largest observation. Reader traffic counts logical checkpoint bytes. Repeated bytes refer to the same request. Transport wait is already inside elapsed time. Runtime peaks exclude unmanaged browser allocations.',
    table(['Task','Image','Logical MACs','Reader B','Repeated B','Transport wait µs','Peak transport B','Peak runtime B'],costs),
    table(['Task','Image','Prepared','Shared','Acquired','Early B','Advance proofs','Demand proofs','Proof returns B'],traffic),
    'The diagnostic uses a separately linked image. Each ordinary rank group publishes once per prepared coefficient block. Both the publication call and every borrow previously permuted the activation. Calibration also tries each representation, but those temporary weights cannot serve a later request. The formulas below use the same observed calls for both placements. A change to the provider’s choice of representation can change those calls.',
    table(['Task','Publish products','Borrow products','Original activation shuffles','New publication groups','Calibration shuffles before','Calibration groups after','All routed products including calibration'],work),
    'These counts cover different operations. The new publication group permutes bytes and exchanges fields using masks, shifts and XOR. It also incurs local load and store work. Neither operation counts nor the size of a type determine request latency. Direct, compact and lookup visits have no signed-rank permutation to move.',
    '## Derivation and numerical checks',
    'The [compiler](../../prism/obligations/permutation.mjs) inverts the consumer coordinates and derives a byte permutation and common field exchange. The resulting [layout](layout.json) is confined to an unpublished private block. The browser consumes contiguous activation halves and retains the existing publication barrier, grant size, row witness, factors and ordered floating-point fold. Original checkpoint bytes stay immutable. A changed layout cannot borrow a block produced under the other encoding. The rank pool is local to one compiled instance.',
    'The exact integer bound covers arbitrary signed activation bytes and every partial reduction within a '+(groups*lanes)+'-coefficient block. The checks cover '+fmt(layout.cases)+' packed word values, '+fmt(limits.coefficients)+' signed coefficient cases and '+fmt(limits.differential)+' generated output comparisons including changed activations and a partial strip.',
    table(['Linked function','Vector loads','Vector stores','Shuffles','Swizzles','Signed dots'],
      sites.map((r,i)=>[i?'candidate':'control',r.loads,r.stores,r.shuffles,r.swizzles,r.dots])),
    'Static instruction counts come from the linked rank function. The [isolated oracle](rows.json) adds an export to a private module copy. At each shape and width, both modules publish and borrow against the ordered reference. It clears the encoded input for borrowing, checks that the prepared data stays unchanged and verifies '+fmt(combined.scores)+' output positions. Each case compares the mean of the two visits per build. The results describe isolated row execution. They do not determine the production dispatch frequency.',
    table(['Operation','Widths','Cases','Candidate faster'],cases),
    '## Comparing placement on either operand',
    'A separate [isolated trial](peers.json) compiles three visits together. One keeps the original shuffles inside each term. One changes the weight on publication. The [dual visit](axes.mjs) prepares the activation block once for all rows in a tile and keeps the original signed ranks. It uses the private output tile for ordered carries. Each plan receives the same call boundaries, identical input bytes and the admitted row height. The two visits per shape run in opposite orders. Original and activation-side rank bytes must also match exactly.',
    'All three placements matched '+fmt(comparison.scores)+' output positions. The counts below assign each geometry and width to the lowest mean for each phase. A borrowed visit requires a valid earlier publication. The counts do not weight frequency or establish an end-to-end improvement. Only the linked weight candidate entered the full request comparison.',
    table(['Operation','Columns','Original wins','Weight wins','Activation wins','Ties'],
      Object.entries(comparison.byPhase).flatMap(([phase,classes])=>Object.entries(classes).map(([key,r])=>
        [phase,key,r.original,r.weight,r.activation,r.tied]))),
    '## Reproduction',
    'Run `node tools/rank-layout/report.mjs prism/rank-layout` or `node --test test/browser-rank-layout.test.mjs`. With the prepared Wllama tree, pinned build environment, local checkpoint, host pressure counters and Console access, run `bash tools/rank-layout/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH`.'
  ].join('\n\n')+'\n';
}
if(import.meta.main)process.stdout.write(report(process.argv[2]));
