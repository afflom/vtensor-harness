// Render only after verifying the original logs, model and both Console flows.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {verify,coverage} from './verify.mjs';
const {verify:transfer}=await import('../image/transfer-evidence.mjs');
const dir=process.argv[2];
await verify(dir);
await transfer(dir);
const read=k=>JSON.parse(readFileSync(join(dir,k+'.json')));
const {gate,results}=read('decision'),rows=read('rows'),extent=read('extent');
const {shapes,single,shared}=coverage(rows);
const n=x=>x.toLocaleString('en-US');
const ms=arm=>rows.records.reduce((total,{times})=>total+times[arm].reduce((a,b)=>a+b)/times[arm].length,0).toFixed(2);
const sec=x=>(x/1000).toFixed(2);
const chat=read('local'),sweep=read('oracle');
const table=Object.entries(results).flatMap(([phase,{endpoints}])=>endpoints.map(
  ({workload,clock,control,candidate})=>'| '+[phase,workload,clock,sec(control),sec(candidate)].join(' | ')+' |'));
const prompt=read('forward-candidate-prefill');
console.log('# Browser image and coefficient lifetimes\n');
console.log('**'+(gate.eligible?'Eligible for separate deployment checks.':'Retain the released numerical module.')+
  '** The [decision](decision.json) checks each clock in both launch orders and the combined observations. Every comparison must improve at least one endpoint and regress on none.\n');
console.log('## Ship the model once\n');
console.log('The [independent export](../offline/README.md#export-an-independent-browser-bundle) takes an existing model folder, reads the authenticated placement and writes the browser operands in physical order. It verifies the receiving medium in logical checkpoint order. The [production extent](extent.json) covers '+n(extent.operandBytes)+' bytes and excludes '+n(extent.unownedBytes)+' unrelated bytes. The physical offsets and logical file size are preserved. There is no GGUF staging step.\n');
console.log('A [fresh chat](local.json) using the verified full-size source bundle completed in '+sec(chat.completionMs)+' seconds with zero external or model HTTP requests. Chromium went offline before selecting the model. Other build and verification work overlapped that run. The [transfer receipt](transfer.json) covers the source, extent and offline observations. Independent destination creation and source removal were tested with [sparse fixtures](../../test/browser-transfer-image.test.mjs). A second full-size export was not written.\n');
console.log('## Resolve the last use inside each strip\n');
console.log('The [compiler](../../tools/coefficient-stream/lower.mjs) derives the independent column relation from the [linear-use program](../obligations/linear.mjs). It joins the existing grouped coefficient producer to the SIMD consumer for a singleton strip, including a tail. One group is live in that source expression. A wider strip retains the [shared prepared block](../coefficient-grant/README.md). Decoding, lane correspondence and ordered reductions come from the same source. Fallible reads precede updates to the public accumulator. The linked module still contains both paths. This gives no bound on JIT spilling or cache traffic.\n');
console.log('Across '+n(shapes)+' shapes of Q4_K, Q5_K and Q6_K, [linked outputs](rows.json) matched by bits for '+n(single)+' singleton and '+n(shared)+' shared outputs. Summing mean single-column matrix times gave '+ms(0)+' ms for control and '+ms(1)+' ms for the candidate. The [independent sweep](oracle.json) checked '+n(sweep.activations)+' activation cases and '+n(sweep.scales)+' scale cases. These samples do not exhaust the numerical domain.\n');
console.log('## Fresh Chromium measurements\n');
console.log('The [protocol](protocol.json) binds the original worker and both WASM digests. Each run used an empty prompt cache and the same local model image. The [result](equivalence.json) also binds the continuation, damage and incomplete-image checks. Each order has one observation per arm and workload. Host load can vary.\n');
console.log('| Order | Task | Clock in source | Control (s) | Candidate (s) |\n|---|---|---|---:|---:|');
console.log(table.join('\n'));
console.log('\nThe '+prompt.usage.prompt+'-position [candidate prompt](forward-candidate-prefill.json) issued '+n(prompt.sourceBytes)+' reader bytes and '+n(prompt.counters.routeMacs)+' routed multiply-accumulates. Its runtime peak was '+n(prompt.runtimePeakBytes)+' bytes, with a separate transport peak of '+n(prompt.transportPeakBytes)+' bytes. Those peaks may overlap. Reader bytes do not establish disk traffic. The grouped projection change does not eliminate the routed arithmetic.\n');
console.log('## Reproduce\n');
console.log('Run the first command in a new scratch directory with the [prepared browser tree](../shell/README.md). The report replays the published evidence without downloading weights.\n');
console.log('~~~sh\nbash tools/coefficient-stream/qualify.sh "$WLLAMA" "$BUNDLE/model" "$SCRATCH"\nnode tools/image/offline.mjs "$SCRATCH/control" "$BUNDLE" "$SCRATCH/results/local.json"\nnode tools/image/transfer-evidence.mjs "$SCRATCH/results" "$BUNDLE"\nnode tools/coefficient-stream/report.mjs prism/coefficient-stream\n~~~');
