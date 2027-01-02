import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {fields as segments} from '../segments/telemetry.mjs';
import {replace,bind,bundleTelemetry} from '../ready/lower.mjs';
import {hash} from '../pins/lower.mjs';
import {plan} from '../critical/lower.mjs';
import {publicationCut} from '../../prism/obligations/publication-cut.mjs';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import admission from '../../prism/publication-cut/admission.json' with {type:'json'};
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};

const target=new URL('../settle/lower.mjs?publication-cut',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==target.href)return r;
  return {...r,source:Buffer.from(r.source).toString()+'\nexport {parent,lower};'};
}});
const pass=await import(target).finally(()=>hook.deregister());
const {guest}=bindLifecycle({...admission,prismModel:admission.validation.prismModel});
const mask=axes=>axes.reduce((n,a)=>n|1<<a,0);
const law=publicationCut(plan.manifest,(x,y)=>{
  const bits=guest.kappa_eval(mask(x),mask(y));
  return x.filter(a=>bits&(1<<a));
});
export const relation={graph:plan.key,law,guest:admission.wasm.blake3};
import {observe} from './observe.mjs';

const names=Object.keys(law.classes);
const labels=['groups','span_us',...names.flatMap(k=>[k+'_jobs',k+'_bytes']),
  ...Object.keys(law.effects).map(k=>k+'_us')];
export const fields=Object.fromEntries(labels.map(k=>['vtensor.publication.'+k.replace(/[A-Z]/g,c=>'_'+c.toLowerCase()),'cut_'+k]));
const stats=Object.values(fields).map(k=>k+':0,').join('');
const zero=JSON.stringify(Object.fromEntries(names.map(k=>[k,0])));

export function dispatch(){
  // All previous advances must have settled or withdrawn before reusing
  // the team's one sequencing word. It never names a payload.
  let t=pass.dispatch();
  t=replace(t,'if(!issued.size){','if(!issued.size){team.beginCut();');
  t=replace(t,'const job=issued.get(key);','const job=issued.get(key);span.advanced=!!job;');
  return replace(t,'return {extend,match,consume,withdraw,','return {hasAdvance:()=>issued.size>0,extend,match,consume,withdraw,');
}

export function specialize(name,t){
  if(name==='lane.mjs'){
    t=replace(t,'data:{bytes,id,source,relative,stride}', 'data:{bytes,id,source,relative,stride,done}');
    return replace(t,'if(source)self.postMessage({id,payload,micros,relative,buffer:bytes.buffer}',
      'if(source)self.postMessage({id,payload,micros,relative,ordinal:done?Atomics.add(done,0,1):undefined,buffer:bytes.buffer}');
  }
  if(name==='lanes.mjs'){
    t=replace(t,'proofLanes:0',stats+'proofLanes:0');
    t=replace(t,'const lanes=[];',`const lanes=[];
  const done=new Uint32Array(new SharedArrayBuffer(Uint32Array.BYTES_PER_ELEMENT));
  function beginCut(){
    if(lanes.some(l=>l.pending))throw Error('Undrained publication cut');
    Atomics.store(done,0,0);
  }`);
    t=replace(t,'lane.worker.postMessage({id,source,relative,stride})',
      'lane.worker.postMessage({id,source,relative,stride,done:demand?undefined:done})');
    t=replace(t,'task.resolve({verified:task.key,buffer:data.buffer,micros:data.micros});',
      'task.resolve({verified:task.key,buffer:data.buffer,micros:data.micros,ordinal:data.ordinal});');
    return replace(t,'return {stats,admit,batch,stop,prepare,',
      'return {beginCut,cut:()=>Atomics.load(done,0),stats,admit,batch,stop,prepare,');
  }
  if(name!=='gather.mjs')return t;
  const start='const reads = await Promise.allSettled(keys.map(async key => {';
  const end='for(const read of reads)if(read.status==="rejected"){team.stop(read.reason);throw read.reason;}';
  const accept='known.set(key,grant);';
  assert(t.indexOf('ahead.match(generation,spans)')<t.indexOf(start)&&t.indexOf(start)<t.indexOf(accept)
    &&t.indexOf(accept)<t.indexOf(end));
  t=replace(t,start,'const cut=ahead.hasAdvance()?team.cut():0,opening=performance.now();'+start);
  t=replace(t,accept,accept+'spans.get(key).accepted=performance.now();');
  t=replace(t,end,end+'\n  cutObserve(team.stats,spans,cut,opening,stride,cutClass,cutPrice,'+zero+');');
  return 'const cutObserve='+observe.toString()+';\nfunction cutClass(issued,witness,peer,computed){'+law.classify+
    '}\nfunction cutPrice(t,stats){'+law.body+'}\n'+t;
}
export function prelude(){
  return pass.parent.bundle('iife',{lower:(name,text)=>specialize(name,pass.lower(name,text)),
    modules(b){b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:dispatch(),loader:'js'}));}});
}
export async function build(control){
  const base=await pass.prelude('iife'),program=await prelude();
  assert.equal(hash(base),prior.binding.operand.prelude);
  const src=readFileSync(join(control,'esm/index.js'),'utf8');
  const {proof,output}=bind(src,base,program,prior);
  const schema={...prior.binding.operand.telemetry.fields,...fields};
  const telemetry=await bundleTelemetry({...segments,...schema});
  const reader=readFileSync(join(control,'examples/main/overlay/src/lib/wllama/weight-reader.mjs'),'utf8');
  assert.equal(identity(reader),prior.binding.modules['weight-reader']);
  const marker='const cells = { issuedBytes:0,';
  const patched=replace(reader,marker,marker+stats);
  return {output,reader:patched,telemetry,owner:{worker:proof,wasm:prior.wasmSha256,base:prior.worker,relation,
    program:hash(program),reader:identity(patched),telemetry:identity(telemetry),fields}};
}
