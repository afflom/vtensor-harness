// Render only verified facts. Keep the unmatched accounting domains visible.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {verify} from './verify.mjs';
import {resolve} from './resolve.mjs';
import {execution} from '../grid-index/meter.mjs';
import previous from '../../prism/grid-index/exposure.json' with {type:'json'};

const fmt=n=>n.toLocaleString('en-US');
const seconds=ms=>(ms/1000).toFixed(3);
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const table=(columns,rows)=>[columns,columns.map(()=>'---'),...rows].map(c=>'| '+c.join(' | ')+' |').join('\n');

export function report(dir){
  const receipt=verify(dir);
  const {selection,work}=read(dir,'selection');
  const {combined}=selection;
  const {eligible:promote,selected,missing,program}=resolve(selection);
  const {placement}=read(dir,'projection').plan;
  const prior=execution(previous),current=read(dir,'exposure');
  assert.equal(current.operands,previous.operands);
  assert.deepEqual(current.scores,previous.scores);
  assert.equal(current.pins.routeMacs,previous.pins.routeMacs);
  const times=['initial','independent','combined'].flatMap(stage=>
    selection[stage].observations.map(r=>[stage,r.workload,r.clock==='wallMs'?'Launch':'Inference',r.pairs,
      seconds(r.control),seconds(r.candidate)]));
  const resources=[];
  for(const task of ['prefill','generation']){
    const observations=[...read(dir,task),...read(dir,'confirmation/'+task)];
    for(const image of ['control','candidate']){
      const runs=observations.filter(r=>r.module===combined[image]);
      const peak=k=>fmt(Math.max(...runs.map(x=>x[k])));
      const mean=k=>fmt(Math.round(runs.reduce((n,x)=>n+x[k],0)/runs.length));
      resources.push([task,image,mean('sourceBytes'),mean('firstReadBytes'),mean('withinReadBytes'),
        peak('transportPeakBytes'),peak('runtimePeakBytes')]);
    }
  }
  const activity=Object.entries({
    'Disclosed coefficient positions':'promised','Tile coefficient visits':'physical',
    'Repeat positions across tiles':'extraCoordinates','Products on calibration tiles':'pricedProducts',
    'Additional calibration product-equivalents':'replayedProducts','Total evaluated product-equivalents':'executedProducts'
  }).map(([name,key])=>[name,fmt(prior[key]),fmt(work[key])]);
  const verdict=promote?'Candidate eligible for delivery checks':'Retain the deployed image';
  const regressed=selection.combined.regressions.map(r=>r.workload+' '+r.clock).join(', ');
  return [
    '# Browser column placement',
    '**'+verdict+'.** The selected module is `'+selected+'`. '+(regressed?'Combined regressions occurred on '+regressed+'. ':'')+
    'See the [decision](selection.json) and [Prism Console receipt](equivalence.json) `'+receipt+'`.',
    'The [shared proof compiler](../obligations/resolution.mjs) resolved the verified comparisons to program `'+program+'`. '+
    (missing.length?'Unmet performance conditions include '+missing.map(path=>'`'+path.join(' / ')+'`').join(', ')+'.':'All required performance conditions were established.'),
    '## Compiled demand',
    'The [Console admission program](emission.json) runs locally at build time. Its set difference identifies which result axes the immutable weight lacks. The [indexed compiler](../../prism/obligations/demand.mjs) independently checks that the column axis can share each weight while every output owns an ordered carry. The [browser binding](../../tools/column-domain/lower.mjs) projects that same domain into GGML and Rust. It preserves the numerical kernels, reduction order, mapped activation addresses and rank publication rule.',
    'The [placement](projection.json) spans up to '+placement.width+' columns per pass, compared with '+placement.layout.columns+' before. Larger demands continue across passes. The simultaneous pointer vectors, result tile and private carry occupy at most '+fmt(combined.workspace.peak)+' bytes inside the inherited '+fmt(combined.workspace.limit)+' byte grant. The separate check matrix requires at most '+fmt(combined.workspace.verification)+' bytes against its '+fmt(combined.workspace.verificationLimit)+' byte allowance. These array bounds exclude stack spills, code, metadata and the rest of the provider.',
    'The linked [row test](rows.json) matched '+fmt(combined.scores)+' output values by bits across both IQ3 formats, including partial strips and the first width beyond the grant. It used authenticated weights and deterministic inputs.',
    '## Fresh Chromium trials',
    'Each block used candidate, control, control, candidate with '+combined.workers+' workers and local checkpoint files. The [sealed confirmation](protocol.json) reversed workload order. Prefill used 48 uncached positions and one generated position. Generation used one uncached position and eight generated positions. Launch includes setup and teardown. Times are means in seconds.',
    table(['Block','Workload','Clock','Pairs','Control','Candidate'],times),
    'The [Desktop pricing expression](../../bare-metal/context/system/algebra.mjs) runs over whole observed launches in both directions. Its [browser binding](../../tools/column-domain/settle.mjs) accounts once for activation, inference and the remaining elapsed interval. An independent check compares the result with the existing promotion rule. Host load varies. These observations do not establish predictive rates for different hosts or prompts.',
    table(['Workload','Image','Mean reader B','Mean first B','Mean within-request repeat B','Transport peak B','Runtime peak B'],resources),
    'Reader volume includes proof bytes. The occupancy columns are maxima reported by the runtime. The measurements do not resolve physical disk reads, process RSS or the time attributable to OS scheduling.',
    '## Work behind one prompt',
    'The [separate observer](exposure.json) reconciles '+fmt(current.pins.transportColumns)+' routed columns and '+fmt(current.pins.routeMacs)+' logical products. Its clock never enters admission. The earlier [grid observer](../grid-index/exposure.json) used the previous split on the same ordered operands. It was a separate diagnostic image. Calibration depends on the worker and tile geometry.',
    table(['Measure','Earlier observer','Compiled placement'],activity),
    'Each coefficient visit counts a position presented to a tile. Additional numerical evaluations during calibration are charged separately. Product-equivalents measure evaluation size, independent of instruction count or elapsed time.',
    '## Reproduce',
    'Run `node tools/column-domain/report.mjs prism/column-domain` to verify and regenerate this report. Run `node --test test/browser-column-domain.test.mjs` for the invariant checks. With the browser toolchain, Chromium, a prepared Wllama tree, checkpoint files and Console access, run `bash tools/column-domain/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH`. The qualification writes to scratch only.'
  ].join('\n\n')+'\n';
}
if(import.meta.main)process.stdout.write(report(process.argv[2]));
