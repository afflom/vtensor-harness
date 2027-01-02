import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {fields as segments} from '../segments/telemetry.mjs';
import {replace,bind,bundleTelemetry} from '../ready/lower.mjs';
import {hash} from '../pins/lower.mjs';
import {plan} from '../critical/lower.mjs';
import {credit} from '../../prism/obligations/transport-credit.mjs';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import admission from '../../prism/transport-credit/admission.json' with {type:'json'};
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};

const target=new URL('../settle/lower.mjs?credit',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==target.href)return r;
  return {...r,source:Buffer.from(r.source).toString()+'\nexport {parent,lower};'};
}});
const pass=await import(target).finally(()=>hook.deregister());
const {guest}=bindLifecycle({...admission,prismModel:admission.validation.prismModel});
const mask=axes=>axes.reduce((n,a)=>n|1<<a,0);
const law=credit(plan.manifest,(x,y)=>{
  const bits=guest.kappa_eval(mask(x),mask(y));
  return x.filter(a=>bits&(1<<a));
});
export const relation={graph:plan.key,law,guest:admission.wasm.blake3};
export const fields={'vtensor.transport.recycled_jobs':'recycledJobs',
  'vtensor.transport.recycled_bytes':'recycledBytes','vtensor.transport.live_peak_bytes':'livePeakBytes'};

function slice(text,start,end){
  const i=text.indexOf(start),j=text.indexOf(end,i+start.length);
  assert(i>=0&&j>i,start);
  return text.slice(i,j);
}
export function dispatch(){
  let src=pass.dispatch();
  const edit=(from,to)=>{src=replace(src,from,to);};
  // Factor out the existing authorized coordinate projection and dispatch.
  // All scheduling paths keep the same physical acquisition primitive.
  const projection=slice(src,'    const credit=source.retention','    if(!jobs.size)return;');
  const issue=slice(src,'      if(!issued.size){','\n    }\n  }\n  async function withdraw');
  const start=slice(src,'    let begin=','    for(const offset of offsets)');
  assert.equal(src.split('span.verified=result;').length,3);
  src=src.replaceAll('span.verified=result;','span.verified={micros:result.micros};');
  edit('issued.delete(key);','span.delegated=job.delegated;issued.delete(key);');
  edit('if(transfer){','if(transfer){span.delegated=true;');
  edit('const stats={','const stats={'+Object.values(fields).map(v=>v+':0').join(',')+',');
  edit('if(issued.size||source.length','if((issued.size&&!rolling)||source.length');
  edit(projection,`    const {jobs,proofs,targets}=rolling?.projection??project(source,begin,stride,route,resident);
    if(rolling){
      if(rolling.source!==source||rolling.route!==route||rolling.begin!==begin||rolling.stride!==stride||
         rolling.held||sibling)throw Error('Unsettled transport credit');
      rolling=undefined;
    }
`);
  edit(issue,`      if(issued.has(key))continue;
      parallel-=issue(key,i,source,stride,team,method,parallel,sibling);`);
  edit('  function extend(',`  let rolling;
  function available(grant,held,issued,stride,idle,waiting){${law.body}}
  function project(source,begin,stride,route,resident){
${projection}
    return {jobs,proofs,targets,credit};
  }
  function issue(key,i,source,stride,team,method,parallel,sibling){
${issue}
      stats.livePeakBytes=Math.max(stats.livePeakBytes,issued.size*stride);
      return Number(!!inflight);
  }
  function recycle(source,route,offsets,stride,resident,team,spans){
    if(rolling)throw Error('Duplicate transport owner');
    const active=spans.size*stride;
    if(!Number.isSafeInteger(active)||active>source.capacity||spans.size>source.retention)
      throw Error('Unbound transport credit');
    stats.livePeakBytes=Math.max(stats.livePeakBytes,active);
    if(!route||!spans.size)return;
    if(source.length!==route.length*stride)throw Error('Invalid route extent');
${start.replace('issued.size||','')}
    const next=frontier(source,begin,stride,route);
    if(!next)return;
    begin=next.begin;
    const projection=project(source,begin,stride,route,{has:key=>spans.has(key)||resident.has(key)});
    const {jobs,credit}=projection;
    if(!jobs.size)return;
    const queue=jobs.entries();
    const state=rolling={source,route,begin,stride,projection,held:spans.size};
    return key=>{
      const span=spans.get(key);
      if(rolling!==state||!span||span.released||--state.held<0)throw Error('Invalid transport release');
      span.released=true;
      // Publication will dispatch the remaining work when every leaf is ready.
      if(!state.held||issued.size===jobs.size)return;
      // All consume calls have disclosed their delegated checks before
      // the first completion. A local proof that has not started yet has
      // priority over any work released by this completion.
      let waiting=0;
      for(const span of spans.values())
        if(!span.proof&&!span.delegated&&!span.checking&&!span.released)waiting++;
      const ready=available(credit,state.held,issued.size,stride,team.available(),waiting);
      if(!Number.isSafeInteger(ready)||ready<0)throw Error('Exceeded transport credit');
      for(let n=0;n<ready;n++){
        const job=queue.next();
        if(job.done)break;
        const [key,i]=job.value;
        issue(key,i,source,stride,team,'prove',team.available(),false);
        stats.recycledJobs++;
        stats.recycledBytes+=stride;
      }
      const live=(state.held+issued.size)*stride;
      if(live>credit)throw Error('Exceeded transport credit');
      stats.livePeakBytes=Math.max(stats.livePeakBytes,live);
    };
  }
  function extend(`);
  edit('promise,sibling});','promise,sibling,delegated:!!inflight});');
  edit('costs.abandon();','rolling=undefined;costs.abandon();');
  edit('return {extend,match','return {recycle,extend,match');
  return src;
}

export function specialize(name,text){
  if(name!=='gather.mjs')return text;
  const edit=(from,to)=>{text=replace(text,from,to);};
  edit('place, team, ahead, heap) {','place, team, ahead, heap, route, offsets) {');
  edit('leases.place,team,ahead,heap);','leases.place,team,ahead,heap,route,offsets);');
  const start='const reads = await Promise.allSettled(keys.map(async key => {';
  const work=slice(text,start,'  for(const read of reads)');
  assert(work.includes('spans.get(key).verified??await verify(key,placed)'));
  assert(work.indexOf('ahead.consume')<work.indexOf('place(key,bytes)'));
  assert(work.indexOf('place(key,bytes)')<work.indexOf('verify(key,placed)'));
  assert(work.indexOf('verify(key,placed)')<work.indexOf('known.set(key,grant)'));
  edit(start,'const release=ahead.recycle(generation,route,offsets,stride,payloads,team,spans);\n  '+start);
  edit('const verifiedLeaf=spans.get(key).verified??','spans.get(key).checking=true;const verifiedLeaf=spans.get(key).verified??');
  edit('      known.set(key,grant);',`      known.set(key,grant);
      // Drop the transfer receipt's last source-buffer reference. Only the
      // pinned grant and the separate immutable proof are still required.
      delete spans.get(key).verified;
      release?.(key);`);
  edit('      const bytes=await ahead.consume','      let bytes=await ahead.consume');
  edit('const grant=place(key,bytes);','const grant=place(key,bytes);bytes=undefined;');
  edit('    } finally {\n      leases.finish();',`    } catch(error) {
      await ahead.withdraw();
      throw error;
    } finally {
      leases.finish();`);
  return text;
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
  const peak=fields['vtensor.transport.live_peak_bytes'];
  const counters=Object.values(fields).filter(name=>name!==peak);
  const patched=replace(replace(reader,marker,marker+counters.map(key=>key+':0,').join('')),
    'graphExtraBytes: 0,','graphExtraBytes: 0,'+peak+':0,');
  return {output,reader:patched,telemetry,owner:{worker:proof,wasm:prior.wasmSha256,base:prior.worker,relation,
    program:hash(program),reader:identity(patched),telemetry:identity(telemetry),fields}};
}
