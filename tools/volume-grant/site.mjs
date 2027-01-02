// Compose the sealed grant and coordinate passes. Keep the original
// worker's demand, advance, proof and retirement operations in lockstep.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {join} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {bind,replace} from '../ready/lower.mjs';
import {hash} from '../pins/lower.mjs';
import {compile as parent} from '../arrival/site.mjs';
import reference from '../../prism/linear-use/lifecycle.json' with {type:'json'};

const path=name=>new URL('../'+name+'?volume-grant',import.meta.url).href;
const grants=path('image-grant/site.mjs'),coordinates=path('pitch/lower.mjs');
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==grants&&url!==coordinates)return r;
  let s=Buffer.from(r.source).toString();
  if(url===grants)s+='\nexport {page,pass,lower};';
  else s='import {lower as grant} from "../image-grant/site.mjs?volume-grant";\n'+
    replace(s,'text=base.lower(name,text);','text=grant(name,text);');
  return {...r,source:s};
}});
let grant,pitch;
try{
  grant=await import(grants);
  pitch=await import(coordinates);
}finally{hook.deregister()}

// Both the file-backed volume and the normal cache enter the same
// immutable view algebra. A File cannot carry proof across opens.
export function snapshot(views){
  const owners=new WeakMap();
  return source=>{
    if(views.owns(source))return source;
    if(!(source instanceof Blob))throw Error('Invalid checkpoint source');
    if(owners.has(source))return owners.get(source);
    const view=views.source(source,[[0,source.size]]);
    if(Object.getPrototypeOf(source)===Blob.prototype)owners.set(source,view);
    return view;
  };
}
const original=readFileSync('pages/shards.mjs','utf8');
export async function compile(){
  const {compiled,binding,next,telemetry}=await parent({prelude:pitch.prelude,extra:grant.pass.extra});
  const startup=pitch.startup(compiled.startup);
  compiled.startup=replace(startup,'const blobs = await cached.open();',
    'const blobs = (await cached.open()).map(admitSource);')+'\nconst admitSource=('+snapshot+')(views);\n';
  const reader=grant.page(compiled['weight-reader']);
  compiled['weight-reader']=pitch.reader(replace(reader,'!name||!(blob instanceof Blob)','!name||!views.owns(blob)'));
  compiled.shards=pitch.shards(original);
  compiled.volume=pitch.volume();
  for(const [name,source] of Object.entries(compiled))binding.modules[name]=identity(source);
  return {compiled,binding,next,telemetry};
}
export async function build(module){
  const {compiled,binding,next,telemetry}=await compile();
  const {proof:worker,output:code}=bind(module,await pitch.prior(),next,reference);
  const output=pitch.split(code);
  worker.moduleSha256=hash(output);
  return {compiled,output,telemetry,binding:{worker,...binding}};
}
if(import.meta.main){
  const root=process.argv[2];
  const read=file=>readFileSync(join(root,file),'utf8');
  const write=(file,text)=>writeFileSync(join(root,file),text,{flag:'w'});
  const {compiled,output,telemetry,binding:{worker:proof,...binding}}=await build(read('esm/index.js'));
  assert.deepEqual(JSON.parse(read('pins.json')),{proof:reference.worker,binding:reference.binding});
  const app='examples/main/.build/ui/apps/chat/src/lib/wllama/';
  for(const target of ['examples/main/overlay/src/lib/wllama/',app]){
    for(const [name,digest] of Object.entries(reference.binding.modules))assert.equal(identity(read(target+name+'.mjs')),digest);
    assert.equal(read(target+'shards.mjs'),original);
    assert.equal(identity(read(target+'telemetry.mjs')),reference.binding.operand.telemetry.next);
    for(const [name,text] of Object.entries({...compiled,telemetry}))write(target+name+'.mjs',text);
  }
  // The UI and file splitter must import exactly one view registry.
  write('esm/volume.mjs',"export {views} from '../"+app+"volume.mjs';\n");
  write('volume.mjs',compiled.volume);
  write('esm/index.js',output);
  write('pins.json',JSON.stringify({proof,binding}));
  write('../results/owner.json',JSON.stringify({worker:proof,...binding})+'\n');
  console.log(proof);
}
