import {evidence} from './evidence.mjs';
import {oracle} from './verify.mjs';
import {read as record} from '../incidence/compile.mjs';

const dir=process.argv[2];
await evidence(dir);
const read=k=>record(dir,k);
const {gate,ledger,results}=read('decision');
const data=read('demand'),linked=read('linked');
const {edges,rejectedWasm,rows}=oracle(dir);
const {layout}=read('program');
const format=x=>x.toLocaleString('en-US');
const sec=ms=>(ms/1000).toFixed(3);
const output=console.log;
const line=cols=>output('| '+cols.join(' | ')+' |');
output('# Browser reduction support\n');
output('**'+(gate.eligible?'Eligible for application qualification.':'Keep the released browser module.')+
  '** The [selector](decision.json) checks every endpoint in both launch orders and on the combined observations. No individual kernel timing can authorize delivery.\n');
output('## What can be omitted\n');
output('The [support compiler](../obligations/occupied.mjs) derives the group from the [exact product domain](../subwords/README.md). Each group contains '+layout.ratio+' signed '+layout.word+'-bit cells. Each cell contributes at its original offset, a multiple of '+layout.width+' bits. The [browser lowering](../../tools/occupied/lower.mjs) pairs cells in SIMD128 and takes the bitwise union of their representations. A zero union implies every contribution in this group is exactly zero. A nonzero union says only that some cell is nonzero. Cancellation between different shifts still takes the complete original path.\n');
output('The test is local to the current chunk. Each group already contains the admitted products. A skipped merge leaves the previous bin untouched. Every carry, validation, ordered row update, narrowing, rounding and rejection remains in place. The same reduction consumes prepared operands and evolving state. No state-dependent result is inferred from another transition.\n');
output('## Arithmetic observed during actual requests\n');
output('The [separate observer](../../tools/occupied/meter.mjs) counts all exact reductions using the instrumented program. It samples the cumulative counters at completion on a fresh process. The [receipt](exposure.json) binds the module, matching scores or text and the [counts](demand.json). No clock from this instrumented build enters the release comparison. The counts describe source operations. The number of CPU instructions depends on the browser compiler.\n');
output('| Task | Scalar products | Merge groups | Active groups | Original merge terms | Omitted terms | Remaining zero terms |\n|---|---:|---:|---:|---:|---:|---:|');
for(const [task,r] of Object.entries(data))line([task,...[r.products,r.groups,r.activeGroups,r.originalMergeTerms,r.avoidedMergeTerms,r.zeroTermsInActiveGroups].map(format)]);
output('\nThe support test itself reads the cells, and the program still multiplies the input factors. The direct short reduction contributes scalar products but has no merge. The remaining zero terms share an active group with at least one nonzero cell. A finer partition may have a larger decision cost.\n');
output('## Numerical agreement\n');
output('The [edge checks](edges.json) compared '+format(edges)+' cases covering all finite input exponent pairs, cancellation, subnormal results and chunk boundaries. The [rejection checks](rejection.json) compared state and outputs after '+format(rejectedWasm)+' failures. The [linked check](linked.json) matched the scratch requirement, state and output bytes across '+linked.rows.length+' cases on private exports from the two actual modules. The delta function contains '+linked.modules[1].tests+' static SIMD any-true sites in the candidate. The modules contain '+linked.modules.map(m=>format(m.bytes)).join(' and ')+' bytes respectively.\n');
output('| Isolated row trials | Paired observations | Total control (ms) | Total candidate (ms) |\n|---|---:|---:|---:|');
for(const projection of [true,false]){
  const group=rows.map(s=>s.split(',')).filter(r=>r[2]===String(projection));
  line([projection?'Projection':'Replay',group.length,...[5,6].map(i=>(group.reduce((n,r)=>n+Number(r[i]),0)/1e6).toFixed(3))]);
}
output('\nThe [isolated WASM runs](rows.csv) use deterministic inputs. Each row records width, gate count, projection, repetitions, reverse order, control nanoseconds and candidate nanoseconds.\n');
output('## Fresh browser launches\n');
output('The [Console protocol](protocol.json) binds the [verified model](delivery.json), the released worker, both module digests and the launch order. Chromium executed the public fixtures with the normal volume loader. These times cover the worker outside the chat UI. The [result](equivalence.json) checks the fresh scores, response, usage, lifecycle, damaged transfer and incomplete image.\n');
output('| Order | Task | Endpoint | Control (s) | Candidate (s) |\n|---|---|---|---:|---:|');
for(const [order,{endpoints}] of Object.entries(results))for(const r of endpoints)
  line([order,r.workload,r.clock,sec(r.control),sec(r.candidate)]);
output('\n| Order | Task | Arm | Reader bytes | Routed MACs | Runtime peak bytes | Retired bytes | Transport wait (s) |\n|---|---|---|---:|---:|---:|---:|---:|');
for(const r of ledger)line([r.phase,r.task,r.arm,...[r.transportBytes,r.numericalMacs,r.peakRuntimeBytes,r.retiredBytes].map(format),
  sec(read([r.phase,r.arm,r.task].join('-')).counters.transportWaitMicros/1000)]);
output('\nReader bytes include cache hits. Runtime peaks exclude the browser process and OS caches. Retirement is cumulative. Transport wait can include verification and other work. These observations cannot be added to elapsed time. Each order has one observation per arm and task. Host contention and placement can differ between runs.\n');
output('## Streaming displacement\n');
output('| Order | Arm | Distinct expert bytes | Repeated expert bytes | Other reader bytes | Peak pool bytes |\n|---|---|---:|---:|---:|---:|');
const streams=ledger.filter(r=>r.task==='stream');
for(const r of streams)line([r.phase,r.arm,...[r.transportBytes-r.repeatedBytes-r.otherBytes,
  r.repeatedBytes,r.otherBytes,r.peakPoolBytes].map(format)]);
output('');
for(const phase of new Set(streams.map(r=>r.phase))){
  const pair=streams.filter(r=>r.phase===phase);
  const delta=key=>pair.find(r=>r.arm==='candidate')[key]-pair.find(r=>r.arm==='control')[key];
  output('- In '+phase+' order, the candidate minus control difference was '+format(delta('repeatedBytes'))+
    ' repeated expert bytes and '+format(delta('retiredBytes'))+' retired bytes.');
}
output('\nThese are logical reader and provider counters. The measurements do not isolate physical disk reads or establish that retirement caused the elapsed time difference. A placement comparison needs to control the ordered stream of demands and their overlap.\n');
output('## Reproduce\n\nUse the [prepared browser tree](../shell/README.md), the [offline bundle](../offline/README.md) and an empty scratch directory. The first two commands require Console access. The report replays the receipts locally.\n');
output('~~~sh\nbash tools/occupied/qualify.sh "$WLLAMA" "$BUNDLE/model" "$SCRATCH"\nbash tools/occupied/diagnose.sh "$SCRATCH" "$BUNDLE/model"\nnode tools/occupied/report.mjs prism/occupied\n~~~');
