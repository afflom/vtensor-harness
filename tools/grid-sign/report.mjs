import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {publicVerify,compare} from './verify.mjs';

const dir=process.argv[2];
const read=k=>JSON.parse(readFileSync(join(dir,k+'.json')));
const result=compare(dir);
const seal=publicVerify(dir);
const table=(cols,rows)=>[cols,cols.map(()=>'---'),...rows].map(r=>'| '+r.join(' | ')+' |').join('\n');
const seconds=n=>(n/1000).toFixed(3);
const measurements=['initial','independent','combined'].flatMap(p=>result[p].observations.map(r=>
  [p,r.workload,r.clock,r.pairs,...[r.control,r.candidate,r.candidate-r.control].map(seconds)]));
const totals=[],orders=[];
for(const k of ['prefill','generation']){
  const rows=[...read(k),...read('confirmation/'+k)];
  for(const [i,r] of rows.entries())orders.push([k,i+1,r.module===result.combined.control?'control':'candidate',
    r.workers,r.usage.cached,r.usage.prefill,r.usage.generated,seconds(r.elapsedMs),seconds(r.wallMs)]);
  for(const id of ['control','candidate']){
    const group=rows.filter(r=>r.module===result.combined[id]);
    const mean=f=>(group.reduce((a,r)=>a+f(r),0)/group.length).toLocaleString('en-US');
    const peak=k=>Math.max(...group.map(r=>r[k])).toLocaleString('en-US');
    totals.push([k,id,mean(r=>r.sourceBytes),mean(r=>r.firstReadBytes),mean(r=>r.withinReadBytes+r.crossReadBytes),
      mean(r=>r.pins.routeMacs),mean(r=>r.pins.transportColumns),peak('transportPeakBytes'),peak('runtimePeakBytes')]);
  }
}
console.log([
  '# Prism browser coefficient comparison',
  '**'+(result.gate.eligible?'Candidate eligible':'Retain control')+'.** Selected '+result.selected+'. Console receipt '+seal+'.',
  '## Complete workload prices',
  table(['Phase','Workload','Clock','Pairs','Control s','Candidate s','Difference s'],measurements),
  'Difference is candidate minus control. Elapsed measures inference. Wall includes startup and teardown. Neither measures UI rendering or downloading the model. The [selection](selection.json) includes unmet obligations, including each omitted pair. These are observations on this host.',
  '## Independent counters',
  table(['Workload','Program','Mean reader B','First operand B','Repeated operand B','Logical MACs','Columns','Peak transport B','Peak runtime B'],totals),
  'Reader traffic can hit the OS cache. Transport and runtime peaks are provider counters, exclude browser internals and can overlap.',
  table(['Module','Binary B','Magnitude literal B','Signed literal B'],read('images').map(i=>[i.module,i.fileBytes,i.magnitudeLiteralBytes,i.signedLiteralBytes])),
  'Literal bytes count whole contiguous table matches in the binary. The [compiled domain](grid-sign.json) describes addresses used by the compact kernel. Neither count measures dynamic memory traffic.',
  '## Launch order',
  table(['Task','Launch','Image','Workers','Cached','Input','Generated','Request s','Wall s'],orders)
].join('\n\n'));
