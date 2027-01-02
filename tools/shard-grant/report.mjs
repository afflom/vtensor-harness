import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {verify} from './verify.mjs';

const seconds=x=>(x/1000).toFixed(3);
const fmt=n=>n.toLocaleString('en-US');
export async function report(dir){
  const seal=await verify(dir);
  const read=k=>JSON.parse(readFileSync(join(dir,k+'.json')));
  const selection=read('selection'),stream=read('stream');
  const phases=['initial','independent','combined'];
  const clocks=phases.flatMap(phase=>selection[phase].observations.map(({workload,clock,pairs,control,candidate})=>{
    const offset=selection[phase].withheld[workload].map(group=>{
      const row=group.find(o=>o.clock===clock);
      return row.candidate-row.control;
    });
    return [phase,workload,clock,pairs,...[control,candidate,candidate-control,Math.min(...offset),Math.max(...offset)].map(seconds)];
  }));
  const accounting=[],port=[],orders=[];
  for(const task of Object.keys(selection.initial.partitions)){
    const rows=[...read(task),...read('confirmation/'+task)];
    for(const id of ['control','candidate']){
      const trials=rows.filter(r=>r.worker.workerSha256===selection[id]);
      const mean=f=>fmt(trials.reduce((n,r)=>n+f(r),0)/trials.length);
      const max=f=>fmt(Math.max(...trials.map(f)));
      const metric=k=>mean(r=>r.pins[k]);
      accounting.push([task,id,mean(r=>r.sourceBytes),mean(r=>r.firstReadBytes),
        mean(r=>r.withinReadBytes+r.crossReadBytes),metric('routeMacs'),metric('transportColumns'),
        max(r=>r.transportPeakBytes),max(r=>r.runtimePeakBytes)]);
      port.push([task,id,metric('proofLanes'),metric('concurrentProofJobs'),metric('demandProofJobs'),
        metric('sharedProofJobs'),metric('transportWaitMicros'),
        metric('siblingJoinedBytes'),metric('dictionaryTransfers'),...['grantBatches','relatedGrants','firstSelections','crossFileGrants','crossFileTableBytes'].map(k=>id==='candidate'?metric(k):'—')]);
    }
    for(const [i,r] of rows.entries())
      orders.push([task,i+1,r.worker.workerSha256===selection.control?'control':'candidate',
        seconds(r.elapsedMs),seconds(r.wallMs),r.before.load[0],r.after.load[0]]);
  }
  const table=(columns,body)=>[columns,columns.map(()=>'---'),...body].map(row=>'| '+row.join(' | ')+' |').join('\n');
  return [
    '# Browser projection grants',
    '**'+(selection.promote?'Admit candidate':'Retain control')+'.** Selected worker `'+selection.selected+'`. The [Console graph](graph.json) has [receipt](equivalence.json) `'+seal+'`.',
    'A transport grant bounds simultaneous reads. The port grant bounds simultaneous verifier state. Each authorized idle port can own one unresolved leaf. The same reader can authorize independently indexed projections from multiple files in one message. The price key still distinguishes available processors and the shape of the disclosed operation. Publication still waits for full verification and release of the prior numerical reader.',
    '## Fresh launches',
    table(['Phase','Task','Clock','Pairs','Control s','Candidate s','Difference s','Minimum omitting one pair s','Maximum omitting one pair s'],clocks),
    'Elapsed time covers inference. Wall time covers the full launch. Differences subtract the control from the candidate. The [decision](selection.json) prices both clocks and repeats the comparison omitting each adjacent pair in turn. The [confirmation protocol](protocol-graph.json) commits the first block before reversing task order. Both the independent block and the complete sample have to pass. An improvement on a task with no cross-projection traffic cannot establish a benefit from this mechanism.',
    '## Work and placement',
    table(['Task','Worker','Reader B','First operand B','Repeat operand B','Logical MACs','Columns','Peak transport B','Peak runtime B'],accounting),
    'Reader traffic includes row proofs. Reader requests can hit OS caches. The peaks are maxima of the provider counters and exclude browser internals. Logical MACs measure mathematical demand.',
    '## Verification',
    table(['Task','Worker','Helper ports','Advance proofs','Demand proofs on peers','Placed proofs on peers','Transport wait µs','Next projection bytes','Dictionaries','Grant batches','Related grants','First uses','Cross-file grants','Cross-file dictionary bytes'],port),
    'Counts, bytes and waits are per-launch means. A grant batch carries independently sealed dictionaries. Related grants can authorize earlier reads. Joined bytes include only advances that satisfied a later request. Wait time overlaps other work.',
    '## Correctness and delivery',
    'The [lifecycle](lifecycle.json), [withdrawal](withdraw.json) and [coding stream](stream.json) use the candidate. First visible content arrived after '+seconds(stream.firstMs)+' s and the answer finished after '+seconds(stream.totalMs)+' s from submission following activation. The tripling function matched the reference, including Markdown fences despite the request for a bare expression. Local checkpoint fixtures exclude discovery and download.',
    '## Individual measurements',
    table(['Task','Launch','Worker','Inference s','Wall s','Initial load','Final load'],orders),
    'Each [generation](generation.json) and [prompt](prefill.json) run used a fresh Chromium launch. The reversed [generation](confirmation/generation.json) and [prompt](confirmation/prefill.json) trials follow the originals in the table. Load is the one-minute host reading at each boundary. No launch was removed from the primary means.'
  ].join('\n\n');
}
if(import.meta.main)console.log(await report(process.argv[2]));
