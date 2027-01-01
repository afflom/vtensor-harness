// Run the very same emitted unit through the Wasm ABI and compare all fact
// assignments to an independent oracle, including withdrawal while held.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const harness=resolve(process.env.HARNESS||'../..');
const load=path=>import(pathToFileURL(resolve(harness,path)));
const {compile}=await load('prism/obligations/compile.mjs');
const {bind}=await load('prism/obligations/instance.mjs');
const {identity}=await load('src/prism/intent.mjs');
const {kappa}=await load('node_modules/prism-code/src/blake3.mjs');
const {admission:{prismModel}}=JSON.parse(readFileSync('system/decoder.json'));
const law=prismModel.facets.desiredState.execution.equivalence.substitutions.holds;
assert.equal(kappa(readFileSync(law.unit)),law.projection);
const {axes}=law.domain;
const request=Object.fromEntries(Object.entries(axes).map(([role,coordinate])=>
  [role,identity({[role]:coordinate})]));
const binding=identity({binding:axes});
const graph=compile([{...request,port:0,access:'immutable',requires:[binding]}]);
assert.equal(graph.key,law.domain.kernel);
assert.deepEqual(graph.manifest.equations,law.domain.relations);
const bytes=readFileSync(process.argv[2]);
const execute=bind(graph,bytes,kappa(bytes));
const {uses:[use],views:[view],facts}=graph.manifest;
const events=[use.permit,binding,view.verified,use.held];
assert.deepEqual(events.toSorted(),facts);
let checked=0;
function verify(prefix){
  if(prefix.length<events.length){
    for(const state of [false,true])verify([...prefix,state]);
    return;
  }
  const [permission,bound,verified,held]=prefix;
  const eligible=permission&&bound;
  const result=execute(events.filter((_,i)=>prefix[i]));
  const expected={eligible,readable:eligible&&verified,acquire:eligible&&verified&&!held,
    pinned:held,demanded:eligible,prepare:eligible&&!held&&!verified};
  assert.deepEqual(result.map(x=>x.op).sort(),Object.keys(expected).filter(k=>expected[k]).sort());
  checked++;
}
verify([]);
console.log('Verified',checked,'operand snapshots against',graph.key);
