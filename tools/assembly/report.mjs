import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {verify} from './verify.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import fixed from '../../prism/extent-team/catalog.json' with {type:'json'};
import {validate} from '../extent-team/catalog.mjs';
const table=(fields,rows)=>[fields,fields.map(()=>'---'),...rows].map(r=>'| '+r.join(' | ')+' |').join('\n');
const fmt=n=>Math.round(n).toLocaleString('en-US'),s=n=>(n/1000).toFixed(3);

export async function report(dir){
  const seal=await verify(dir);
  const read=name=>JSON.parse(readFileSync(join(dir,name+'.json')));
  const {checks,combined,gate}=read('decision');
  const rows=['first','reverse'].flatMap(block=>Array.from({length:4},(_,i)=>read(block+'-'+i)));
  const jobs=validate(fixed);
  const timing=rows.map((r,i)=>[i+1,r.arm,...[r.longest,r.mountMs+r.verifyMs,r.readyMs,r.firstMs,r.readyMs+r.firstMs,
    r.elapsedMs,r.readyMs+r.elapsedMs,r.wallMs].map(s)]);
  const price=Object.entries(checks).map(([group,observations])=>
    [group,...observations.map(({control,candidate})=>s(candidate-control))]);
  const arms=Object.entries(combined.account);
  return [
    '# Scheduling browser image assembly with fixed proofs',
    '**'+(gate.eligible?'Eligible for deployment testing':'Keep the existing Pages loader')+'.** The [Prism Console receipt](equivalence.json) binds the evidence to `'+seal+'`. '+
    'The [control](../package-source/README.md) and [candidate](../../tools/assembly/lower.mjs) use identical checkpoint data, loader commitments, numerical worker and WASM.',
    '## What can run together',
    'The package identifies '+fmt(pin.runs.reduce((a,b)=>a+b,0))+' image ranges. Forming the entire logical checkpoint in one JavaScript call delays every fixed proof. The [compiler](../../prism/obligations/assembly.mjs) partitions the remaining range references over '+jobs.length+' independent proof dispatches. The provider’s existing verification capacity governs dispatch. After sending each fixed view, the page prepares its share of deferred references while the verification workers can run. The number of references apportions placement work. It does not predict the time to resolve a reference.',
    'The [assembly journal](../../src/prism/assembly.mjs) uses the same fixed views for verification and publication. Each resolution has private state. References are ordered by logical offset, independent of reply order. Both successful verification and complete placement are required before exposing the snapshot to the loader. Deferred expert and embedding reads retain their original integrity checks. The native Blob input contract for cached shards remains unchanged.',
    '## Fresh responses',
    'Each launch uses a fresh Chromium process and the local image with '+rows[0].workers+' workers. It streams the [same question](../fresh-request.json) through the model runtime. The workload has '+rows[0].usage.prompt+' uncached prompt positions and '+rows[0].usage.generated+' generated tokens. All outputs match the reference expression including its unwanted Markdown fence. This checks numerical continuity separately from strict instruction following.',
    'All times below are seconds. The frame gap is the longest interval between animation callbacks from runtime import through the verification join, including the boundary intervals. It indicates responsiveness during preparation. It cannot establish when the UI painted an answer. The first text clock uses the streaming callback. Request clocks begin after activation. The columns including readiness add that interval once. Wall time covers process startup through teardown and excludes model download.',
    table(['Run','Arm','Frame gap','Mount + verify','Ready','First text','Ready + first','Request','Ready + request','Wall'],timing),
    '## Where readiness time went',
    'The clocks below partition readiness. The candidate starts verification before finishing the ordered Blob, so the first column combines those activities. The next interval begins after the join and ends when the numerical loader starts. It includes page planning, weight preparation and any waits. These measurements cannot attribute it to one browser operation.',
    table(['Arm','Mount + verify s','Planning and preparation s','Loader s','Ready s'],arms.map(([arm,a])=>
      [arm,s(a.mountMs+a.verifyMs),s(a.readyMs-a.mountMs-a.verifyMs-a.loadMs),s(a.loadMs),s(a.readyMs)])),
    '## Selection',
    'The [first commitment](protocol.json) precedes the independent order reversal. [Desktop pricing](../../tools/column-domain/settle.mjs) evaluates completed launches. The [admission program](../../tools/column-domain/resolve.mjs) requires improvement without regression across the measured clocks. The table reports candidate minus control means in seconds. Each omission removes one adjacent pair from the pooled observations.',
    table(['Block','Frame gap','Ready','Ready + first','Ready + request','Wall'],price),
    '## Physical accounting',
    'The fixed checks cover '+fmt(rows[0].preflight)+' bytes. The numerical receiver reads '+fmt(rows[0].loaderBytes)+' bytes before requests. Each request visits '+fmt(rows[0].counters.transportColumns)+' routed columns and requires '+fmt(rows[0].counters.routeMacs)+' logical routed multiply-accumulates. Reader bytes count local checkpoint calls. They cannot determine physical disk traffic. The provider peaks exclude browser-internal handles and JavaScript allocation. Wait time can overlap other work.',
    table(['Arm','Mean reader B','Mean transport wait s','Max transport B','Max runtime B'],arms.map(([arm,a])=>{
      const peak=k=>fmt(Math.max(...rows.filter(r=>r.arm===arm).map(r=>r[k])));
      return [arm,fmt(a.sourceBytes),s(a.transportWaitMicros/1000),peak('transportPeakBytes'),peak('runtimePeakBytes')];
    })),
    '## Verification',
    'The [prefill](prefill.json) and [lifecycle](lifecycle.json) cases check the original score and usage records. The [corrupted input](gap.json) and [changed transfer](damage.json) must fail. The [tests](../../test/browser-assembly.test.mjs) cover cancellation, interleaved ownership, reordered replies, incomplete ranges and failure before publication.',
    'The [archived source identities](sources.json) reproduce the original timing commitment. After both timing blocks, a name collision in the damaged-transfer test prevented that negative case from starting. Its generated header map now has a distinct name. The change is confined to that case. The final receipt binds the corrected test, verifier, report and original evidence.',
    'From the repository root run `node tools/assembly/report.mjs prism/assembly` to verify and reproduce this document. Run `bash tools/assembly/qualify.sh PREPARED_WLLAMA PACKAGE EMPTY_SCRATCH` with the pinned build tools, Chromium, local package and Console access to collect a new comparison.'
  ].join('\n\n')+'\n';
}
if(import.meta.main)process.stdout.write(await report(process.argv[2]));
