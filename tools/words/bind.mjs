// Only bind a verified native artifact after independent exhaustive checks.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {patchSet} from '../release-contract.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import parent from '../../prism/word-views/result.json' with {type:'json'};
import service from '../../prism/harness-model.json' with {type:'json'};
import trunk from '../../prism/trunk.json' with {type:'json'};
const {modelKappa,...model}=structuredClone(service);
assert.equal(modelKappa,parent.build.modelKappa);
assert.equal(trunk.root,parent.build.weights);
const data=readFileSync('.local/build/provider/release/libvtensor_backend.so');
const measured=readFileSync('.local/build/words.jsonl','utf8').trim().split('\n').map(v=>JSON.parse(v));
const {heads,d,top}=trunk.parameters.attention;
assert.equal(new Set(measured.map(v=>v.storage)).size,2);
for(const row of measured){
  assert.equal(row.width,d);
  assert.equal(row.rows,heads*top);
  assert.equal(row.patterns,2**(Uint16Array.BYTES_PER_ELEMENT*8));
  assert(row.lengths>d && row.wallNs.length===4 && row.wallNs.every(n=>Number.isSafeInteger(n)&&n>0));
}
const {runtime,execution}=model.facets.desiredState;
assert.equal(runtime.patchKappa,parent.build.patchKappa);
const next=patchSet();
assert.notEqual(next,runtime.patchKappa);
runtime.patchKappa=next;
execution.schedule.previousProvider=runtime.native.providerSha256;
runtime.native.providerSha256=createHash('sha256').update(data).digest('hex');
assert.notEqual(runtime.native.providerSha256,execution.schedule.previousProvider);
execution.schedule.routed.backend=kappa(data);
execution.context.kvAllocation.workspace+=' Resolve ordered transfers from the declared source layout, representation and optional selection domain. Preflight every index and address before writing. Consume disjoint proven spans in logical order, with direct storage copies or the verified binary16 and bfloat16 projection into binary32. Preserve alias ordering and separate coordinate planes.';
writeRecord('prism/harness-model.json',{...model,modelKappa:identity(model)});
console.log({modelKappa:identity(model),backend:execution.schedule.routed.backend});
