import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {verify} from './verify.mjs';
const read=(dir,k)=>JSON.parse(readFileSync(join(dir,k+'.json')));
const fmt=n=>n.toLocaleString('en-US');
const table=(fields,rows)=>[fields,fields.map(()=>'---'),...rows].map(r=>'| '+r.join(' | ')+' |').join('\n');

export function report(dir){
  const seal=verify(dir);
  const {selection,decision,observed,priorWork}=read(dir,'selection');
  const {combined}=selection;
  const {workers,scores}=combined;
  const {acquisition:a}=observed;
  const sample=read(dir,'exposure');
  const comparison=['initial','independent','combined'].flatMap(stage=>
    selection[stage].observations.map(({workload,clock,pairs,control,candidate})=>
      [stage,workload,clock,pairs,...[control,candidate].map(n=>(n/1000).toFixed(3))]));
  const resources=[];
  for(const task of ['prefill','generation']){
    const rows=[...read(dir,task),...read(dir,'confirmation/'+task)];
    for(const mode of ['control','candidate']){
      const runs=rows.filter(r=>r.module===combined[mode]);
      const mean=f=>fmt(Math.round(runs.reduce((s,r)=>s+f(r),0)/runs.length));
      const peak=k=>fmt(Math.max(...runs.map(r=>r[k])));
      resources.push([task,mode,mean(r=>r.sourceBytes),mean(r=>r.withinReadBytes),
        mean(r=>r.rowProofReads),mean(r=>r.firstVerifyBytes+r.withinVerifyBytes+r.crossVerifyBytes),peak('transportPeakBytes'),peak('runtimePeakBytes')]);
    }
  }
  const productRows=Object.entries({
    'Tile coefficient visits':'physical','Repeat positions':'extraCoordinates',
    'Calibration tile products':'pricedProducts','Evaluations per calibration':'evaluations',
    'Extra product-equivalents':'replayedProducts','Evaluated product-equivalents':'executedProducts'
  }).map(([k,f])=>[k,fmt(priorWork[f]),fmt(observed[f])]);
  return [
    '# Browser calibration ownership',
    '**'+(decision.eligible?'Eligible for delivery checks':'Retain the deployed image')+'.** '+
    'The shared [Desktop proof program](../obligations/resolution.mjs) selected `'+decision.selected+'`. '+
    (decision.missing.length?'Unmet comparisons include '+decision.missing.map(x=>x.join(' / ')).join(', ')+'. ':'')+
    '[Prism Console](equivalence.json) sealed the dependencies under `'+seal+'`.',
    '## What is shared',
    'The [admission program](emission.json) resolves the worker axis missing from an immutable measurement. '+
    'The [column plan](projection.json) still owns the ordered reductions. '+
    'A provider shares the first checked prices for each complete geometry and row implementation. '+
    'Every worker retains private observations, inputs and outputs. While publication is pending the admitted reference computes that caller’s own result. '+
    'The bit comparisons check a measured tile. They do not prove equivalence for every possible operand.',
    '## Arithmetic',
    'The [separate observer](exposure.json) recorded '+fmt(a.bindings)+' worker bindings to '+fmt(a.geometries)+
    ' distinct geometries, '+fmt(a.publications)+' completed publications and '+fmt(a.pending)+' tiles arriving during admission. '+
    'The '+fmt(sample.pins.transportColumns)+' routed columns still require '+fmt(sample.pins.routeMacs)+' logical products.',
    table(['Measure','Previous column observer','Shared pricing observer'],productRows),
    'For the observed bindings, eliminating duplicate evaluations within a calibration accounts for '+fmt(observed.eliminatedByEquivalence)+
    ' product-equivalents. Sharing across workers accounts for another '+fmt(observed.eliminatedByScope)+
    '. These are counterfactual counts on the same trace. The [earlier diagnostic](../column-domain/exposure.json) ran separately, so its worker assignments can differ. '+
    'Products measure numerical demand. They do not count instructions or predict savings in seconds.',
    '## Browser comparison',
    'The linked [row comparison](rows.json) checked '+fmt(scores)+' outputs by bits. Fresh Chromium sessions used '+workers+
    ' workers and local checkpoint files. [Confirmation](protocol.json) reverses workload order. '+
    'The comparison balances both image orders. The observer contributes no timing evidence.',
    table(['Stage','Workload','Clock','Pairs','Control s','Candidate s'],comparison),
    table(['Workload','Image','Mean reader B','Mean repeat payload B','Mean proof reads B','Mean verified B','Peak transport B','Peak runtime B'],resources),
    'The [pricing algebra](../../bare-metal/context/system/algebra.mjs) compares complete launches, including readiness. '+
    'Runtime counters omit external process memory. Reader traffic is independent of physical disk caching. '+
    'These tests exclude the public download path and do not measure full chat latency.',
    '## Reproduce',
    'Run `node tools/price-scope/report.mjs prism/price-scope` to replay the evidence or `node --test test/browser-price-scope.test.mjs` for the invariants. '+
    'With the existing browser build environment, checkpoint and Console access, run `bash tools/price-scope/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH`. All builds stay in scratch.'
  ].join('\n\n')+'\n';
}
if(import.meta.main)process.stdout.write(report(process.argv[2]));
