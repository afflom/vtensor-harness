import {verify} from './verify.mjs';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.argv[2];
await verify(dir);
const read=k=>JSON.parse(readFileSync(join(dir,k+'.json')));
const {results,gate,ledger}=read('decision'),linked=read('linked'),proof=read('program');
const [a,b]=linked.modules;
const image=read('delivery');
const n=x=>x.toLocaleString('en-US');
const sec=x=>(x/1000).toFixed(2);
const mean=xs=>xs.reduce((sum,value)=>sum+value)/xs.length;
const pairs=Object.entries(results).flatMap(([order,{endpoints}])=>endpoints.map(
  ({workload,clock,control,candidate})=>'| '+[order,workload,clock,sec(control),sec(candidate)].join(' | ')+' |'));

console.log('# Exact browser activation arithmetic\n');
console.log('**'+(gate.eligible?'Eligible for application delivery qualification.':'Keep the current numerical module.')+
  '** The [decision](decision.json) checks the complete requests in each order and in combination. Each comparison requires an improvement with no regression on any measured endpoint.\n');
console.log('## Resolve invariant division when compiling the model\n');
console.log('The [lowering](../../tools/rounded/lower.mjs) checks the activation definition and constants against the admitted model. The range reduction discloses a nonnegative residual bounded by the fixed logarithm. Its rounding and the '+(proof.stages.length-1)+' ordered recurrence terms have immutable denominators. The [Prism support compiler](../../prism/obligations/rounded.mjs) propagates the maximum numerator through each monotone step and emits the arithmetic once. The same definition serves every activation. No per-input price search or table allocation is required.\n');
console.log('For each positive even denominator D, let t = n + D/2 and factor D = d × 2^k with odd d. Then x = floor(t / 2^k). The compiler chooses the first power p for which m = ceil(2^p / d) gives x_max × (m × d − 2^p) < 2^p and the full product fits the word. The excess is strictly below 1/d, so floor(x × m / 2^p) is exactly floor(t / D). If this quotient z is odd and t equals z × D, subtract one for ties to even. The [stage certificates](program.json) retain all bounds, including the final upper bound '+n(Number(proof.bound))+'. Other divisions and the final conversion keep their original semantics.\n');
console.log('## Evidence at three levels\n');
console.log('The [scalar comparison](oracle.json) checked the original and generated WASM on all '+n(read('oracle').checked)+' binary32 inputs. It compares output bits and rejection separately. The [linked comparison](linked.json) used a private additional export to reach the actual hyper-connection code. Each single-gate view consumed all '+n(linked.rows[0].count)+' finite BF16 values. The F32 view used the same values. Both views and builds agreed by bits. This does not exhaust all possible multi-input operations.\n');
console.log('The exponential body went from '+a.exp.loops+' loop and '+a.exp.div+' unsigned i64 division sites to '+b.exp.loops+' loops and '+b.exp.div+' such sites. The complete module changed from '+n(a.size)+' to '+n(b.size)+' bytes. These are static counts. The isolated times below include the call boundary and JIT effects.\n');
console.log('| Linked gate | Control mean (ms) | Candidate mean (ms) |\n|---|---:|---:|');
for(const r of linked.rows)console.log('| '+[r.bf16?'BF16':'F32',...r.times.map(v=>mean(v).toFixed(3))].join(' | ')+' |');
console.log('\nThe [Prism Console protocol](protocol.json) fixes the operand image, worker, module digests and launch orders. Each browser probe uses a fresh Chromium process and the verified local image. The prompts and responses are public fixtures. First content uses the worker clock. The wall clock includes startup. These measurements do not time the full chat UI. The [receipt](equivalence.json) binds the outcome to the scores, streamed text, lifecycle, corruption and incomplete-image checks.\n');
console.log('| Order | Task | Recorded field | Control (s) | Candidate (s) |\n|---|---|---|---:|---:|');
console.log(pairs.join('\n'));
console.log('\n## Independent costs\n');
console.log('The [model package](delivery.json) contains '+n(image.logicalBytes)+' checkpoint bytes represented by '+n(image.fileBytes)+' file bytes. The full bundle identity matched the released offline copy. Neither model size nor storage location changed between arms.\n');
console.log('| Order | Task | Arm | Reader bytes | Routed MACs | Peak runtime bytes | Retired bytes | Transport wait (s) |\n|---|---|---|---:|---:|---:|---:|---:|');
for(const x of ledger)console.log('| '+[x.phase,x.task,x.arm,...[x.transportBytes,x.numericalMacs,x.peakRuntimeBytes,x.retiredBytes].map(n),sec(read([x.phase,x.arm,x.task].join('-')).counters.transportWaitMicros/1000)].join(' | ')+' |');
console.log('\nReader traffic can hit operating-system caches. The transport counter spans the gather start to the final buffer arrival. This interval can include local work and overlaps other counters. Routed counts omit activation arithmetic. Retired bytes measure displacement volume and cannot be added to a peak or converted into time without further evidence. Two pairs per task can reveal order sensitivity. They cannot establish a universal speedup.\n');
console.log('## Reproduce\n\nUse a [prepared browser tree](../shell/README.md), the [offline bundle](../offline/README.md) and an empty scratch directory. The full qualification needs Prism Console. The report replays the stored receipts locally.\n');
console.log('~~~sh\nbash tools/rounded/qualify.sh "$WLLAMA" "$BUNDLE/model" "$SCRATCH"\nnode tools/rounded/report.mjs prism/rounded\n~~~');
