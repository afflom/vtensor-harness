// Check every allowed and denied transition in the Console emission.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {kappa}=await import(pathToFileURL(process.argv[2]+'/node_modules/prism-code/src/blake3.mjs'));
const {admission,surface}=JSON.parse(fs.readFileSync('system/console.json'));
const raw=Buffer.from(surface.bodyBase64,'base64');
assert.equal(kappa(raw),surface.blake3);
assert.equal(surface.modelKappa,admission.modelKappa);
assert.equal(admission.complete,true);
const {instance:{exports:g}}=await WebAssembly.instantiate(raw);
const {states,transitions}=admission.prismModel.facets.uml;
const events=[...new Set(transitions.map(t=>t.event))];
assert.equal(g.facet_bitmask(),admission.facetBitmask);
assert.equal(g.uml_state_count(),states.length);
assert.equal(g.uml_initial_state(),states.indexOf('Cold'));
const rows=states.map((from,i)=>'['+events.map((event,j)=>{
 const to=transitions.find(t=>t.from===from&&t.event===event)?.to;
 assert.equal(g.uml_step(i,j),states.indexOf(to));
 return to?'Some(State::'+to+')':'None'
}).join(',')+'],').join('');
const source=fs.readFileSync('.local/products/lifecycle.rs','utf8');
assert.ok(source.replace(/\s/g,'').includes(rows));
const dir='.local/system/';
fs.writeFileSync(dir+'lifecycle.rs',source.replace(/^\/\/ Console .*/,'// Console '+admission.modelKappa)
  .replace(/(static TABLE:[^\n]+\n)[\s\S]*?(\n +\];)/,(_,start,end)=>start+rows+end));
const digest=(paths)=>kappa(Buffer.from(JSON.stringify(paths.map(path=>[path,kappa(fs.readFileSync(path))]))));
const root=digest([dir+'graph.json',dir+'image.pages',dir+'stages.json']);
const surfaceId=digest(['system/console.json','Cargo.lock','checks/generated.json',dir+'provider.rs',dir+'lifecycle.rs','../src/boot.rs',...fs.readdirSync('src').sort().map(n=>'src/'+n)]);
const fields=[admission.modelKappa,root,surfaceId].map(k=>Buffer.from(k.slice('blake3:'.length),'hex'));
const lanes=Buffer.alloc(8);
for(const offset of [0,4])lanes.writeUInt32LE(1,offset); // independent single-CPU reference identity
const id=kappa(Buffer.concat([...fields,lanes]));
fs.writeFileSync(dir+'root',root);
fs.writeFileSync(dir+'activation.rs',[...fields,Buffer.from(id.slice(7),'hex')].map((v,i)=>'const '+['MODEL_ID','WEIGHT_ID','SURFACE_ID','SERIAL_ID'][i]+': [u8;32]=['+[...v].join()+'];').join('\n'));
console.log(root,id,states.length*events.length,'lifecycle checks');
