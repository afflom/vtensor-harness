// Compile the complete admitted domains, before observing an image.
// Values are addressed once. Occurrences (including aliases and order) live
// on the parent. A map key and an array index are different coordinate types.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runtimeCompiler} from '../system/contract.mjs';

const harness=resolve(process.env.HARNESS||'../..');
const {canonicalJson}=await import(pathToFileURL(join(harness,'node_modules/prism-code/src/archive.mjs')));
const {admit,kappa}=await runtimeCompiler(harness);
const address=term=>kappa(Buffer.from(canonicalJson(term)));
const forms=new Map();
function lower(value){
  const term=Array.isArray(value)?['sequence',value.map(lower)]:
    value!==null&&typeof value==='object'
      ?['record',Object.keys(value).sort().map(k=>[k,lower(value[k])])]
      :['literal',value];
  const id=address(term);
  if(forms.has(id))assert.deepEqual(forms.get(id),term);
  else forms.set(id,term);
  return id;
}
const documents={};
for(const folder of ['system','examples']){
  for(const file of readdirSync(folder).filter(f=>f.endsWith('.json')).sort()){
    const path=join(folder,file);
    const raw=JSON.parse(readFileSync(path));
    // Compares every allowed and refused transition against the issued
    // machine and checks authority and all facets. Does not certify the ELF.
    const {modelKappa,states,events,initial,cells,execution}=admit(raw);
    const {facets}=raw.admission.prismModel;
    const transition=address({states,events,initial,cells});
    const bytes=Buffer.from(raw.surface.bodyBase64,'base64');
    const wasm=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
    const steps=states.flatMap((state,i)=>events.map((event,j)=>
      [state,event,wasm.uml_step(i,j)<0?null:states[wasm.uml_step(i,j)]]));
    const families=Object.fromEntries(Object.keys(execution).sort().map(name=>[name,lower(execution[name])]));
    assert(Object.keys(families).length);
    documents[path]={modelKappa,transition,steps,surface:raw.surface.blake3,
      lifecycle:cells.flat().length,refusals:cells.flat().filter(x=>x<0).length,
      facets:lower(facets),families};
  }
}
assert(forms.size&&Object.keys(documents).length);
const scope=address(documents);
console.log(JSON.stringify({scope,documents,terms:Object.fromEntries(forms)}));
