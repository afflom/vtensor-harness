import {registerHooks} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {install} from '../ready/site.mjs';
import {bind,replace} from '../ready/lower.mjs';
import {compile as parent} from '../arrival/site.mjs';
import {manifest,admit} from '../family-grant/views.mjs';
import {scope,scopedManifest,disjoint} from './scope.mjs';
import baseline from '../../prism/linear-use/lifecycle.json' with {type:'json'};

// Import the exact earlier grant pass without changing its sealed source.
const url=new URL('../family-grant/lower.mjs?image-grant',import.meta.url);
const hook=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  return path!==url.href?r:{...r,source:Buffer.from(r.source).toString()+'\nexport {base,lower};'};
}});
const pass=await import(url).finally(()=>hook.deregister());
const digest='((n,o,f)=>('+scopedManifest+')(n,o,f,'+manifest+'))';
const prefix=String(admit).split('  const sorted=batch.slice()');
if(prefix.length!==2)throw Error('Unknown grant verifier');
export const verify=prefix[0]+'  ('+disjoint+')(batch,name);\n}';

function page(source){
  let s=pass.page(source);
  const edit=(key,value)=>{s=replace(s,key,value);};
  edit('const grants=[],opened=new WeakSet();','const sources=('+scope+')();const grants=[],opened=new WeakSet();');
  edit('return {disclose,accept};','return {disclose,accept,register:sources.register,bound:sources.bound};');
  edit('movement.identifyMicros+=elapsed;', 'movement.identifyMicros+=elapsed;'+
    'if(pages?.catalog&&name&&!dictionaries.bound(name,blob))await dictionaries.register(name,blob,indices.get(pages));');
  edit('function disclose(root,name,blob,offsets,stride,spans){',
    'async function disclose(root,name,blob,offsets,stride,index){'+
    'await sources.register(name,blob,index);const spans=sources.resolve(root,name,blob);');
  edit('dictionaries.disclose(tensor,name,blob,offsets,stride,await indices.get(pages)(blob))',
    'await dictionaries.disclose(tensor,name,blob,offsets,stride,indices.get(pages))');
  edit('const frame=i?open(t,name,blob,undefined,t.stride).frame:first.frame;',
    'const owner=sources.owner(t);const frame=i?open(t,owner.name,owner.blob,undefined,t.stride).frame:first.frame;frame.name=owner.name;');
  edit(String(manifest),digest);
  return s;
}
function lower(name,source){
  let s=pass.lower(name,source);
  if(name!=='gather.mjs')return s;
  s=replace(s,String(admit),verify);
  s=replace(s,String(manifest),digest);
  return replace(s,'const {start:base,stride,projection,length}=frame;',
    'const {name,start:base,stride,projection,length}=frame;');
}
function prelude(format){
  return pass.base.parent.bundle(format,{lower,modules(b){
    b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:pass.dispatch(),loader:'js'}));
  }});
}
export async function compile(){
  const output=await parent({prelude,extra:pass.extra});
  const name='weight-reader';
  output.compiled[name]=page(output.compiled[name]);
  output.binding.modules[name]=identity(output.compiled[name]);
  return output;
}
export async function build(module){
  const {compiled,binding,next,telemetry}=await compile();
  const {proof:worker,output}=bind(module,await pass.base.prelude(),next,baseline);
  return {compiled,output,telemetry,binding:{worker,...binding}};
}
if(import.meta.main){
  const root=process.argv[2];
  await install(root,baseline,compile,pass.base.prelude);
  const {proof:worker,binding}=JSON.parse(readFileSync(join(root,'pins.json')));
  writeFileSync(join(root,'../results/owner.json'),JSON.stringify({worker,...binding})+'\n');
}
