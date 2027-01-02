import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {ordered} from '../../prism/obligations/ordered.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {replace} from '../ready/lower.mjs';
import {worker} from '../demand/outcomes.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};

const read=path=>readFileSync(path,'utf8');
export function lower(){
  const plan=ordered(model);
  assert.equal(plan.relation,pin.relation);
  assert.equal(plan.root,pin.root);
  const image=read('src/prism/image-source.mjs');
  const start=image.indexOf('  const files=model.shards.map(');
  assert(start>0&&image.trimEnd().endsWith('}'));
  const snapshot=image.slice(start);
  const adapter=read('src/prism/ordered-source.mjs')+
    "\nimport {packageSource} from './package-source.mjs';\nconst plan="+JSON.stringify(plan)+";\n"+
    `export async function admitted(model,selection,pin,signal){
  const {image,blobs}=selectPlacement(plan,model,selection,signal);
  if(image)return {source:await packageSource(model,selection,pin,signal),bytes:pin.headerBytes+pin.catalogBytes};
  return {source:snapshot(model,blobs),bytes:0};
}
function snapshot(model,blobs){
`+snapshot;
  return {adapter,binding:{plan,source:identity(adapter),snapshot:identity(snapshot),
    worker:prior.worker,wasm:prior.wasmSha256}};
}
export function stage(root){
  const {adapter,binding}=lower();
  assert.deepEqual(worker(root),binding.worker);
  const dir=join(root,'examples/main/.build/ui/apps/chat/src/lib/wllama');
  for(const name of ['image-source.mjs','package-source.mjs','volume.mjs'])
    assert.equal(identity(read(join(dir,name))),identity(read('src/prism/'+name)));
  writeFileSync(join(dir,'ordered-source.mjs'),adapter,{flag:'wx'});
  const path=join(dir,'wllama-server.ts');
  let code=read(path);
  code=replace(code,"import {packageSource} from './package-source.mjs';","import {admitted} from './ordered-source.mjs';");
  code=replace(code,'const result = await packageSource(preset,files,pin,abort.signal);\n        op.bytes(pin.headerBytes+pin.catalogBytes);',
    'const {source:result,bytes} = await admitted(preset,files,pin,abort.signal);\n        op.bytes(bytes);');
  writeFileSync(path,code);
  return binding;
}
if(import.meta.main)console.log(JSON.stringify(stage(process.argv[2]),null,2));
