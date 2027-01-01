// Specialize the existing closed ownership program. Its workspace and
// publication rules are inputs, not alternative runtime modes.
import {registerHooks} from 'node:module';
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {basename,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {hash} from '../pins/lower.mjs';
import {program} from '../pins/program.mjs';
import {identity} from '../../src/prism/intent.mjs';
import previous from '../../prism/loader/lifecycle.json' with {type:'json'};

async function expose(file,internal){
  const url=new URL(file+'?transport',import.meta.url);
  const hook=registerHooks({load(path,context,next){
    const r=next(path,context);
    if(path!==url.href)return r;
    return {...r,source:Buffer.from(r.source).toString()+'\nexport {'+internal+'};'};
  }});
  try{return (await import(url.href))[internal];}finally{hook.deregister();}
}
const transform=await expose('../pins/lower.mjs','transform');
export const bundleTelemetry=await expose('../pins/telemetry.mjs','bundle');

export const fields={
  'vtensor.route.issued_bytes':'issuedBytes',
  'vtensor.route.joined_bytes':'joinedBytes',
  'vtensor.route.withdrawn_bytes':'withdrawnBytes',
  'vtensor.route.lead_us':'transportLeadMicros',
  'vtensor.route.wait_us':'transportWaitMicros',
  'vtensor.route.frontiers':'transportFrontiers',
  'vtensor.route.columns':'transportColumns',
  'vtensor.route.products':'transportProducts',
  'vtensor.proof.concurrent_bytes':'concurrentProofBytes',
  'vtensor.proof.concurrent_jobs':'concurrentProofJobs',
  'vtensor.proof.shared_jobs':'sharedProofJobs',
  'vtensor.proof.shared_bytes':'sharedProofBytes'
};
export function replace(text,key,value){
  assert.equal(text.split(key).length,2,key);
  return text.replace(key,()=>value);
}
function specialize(name,text){
  const edit=(key,value)=>{text=replace(text,key,value);};
  switch(name){
    case 'resolve.mjs':
      edit('return {open,select,stats};','return {open,select,stats,key:(g,i)=>leaf(g.table,i)};');
      break;
    case 'gather.mjs':{
      const marker='const leases=ownership(decide,pool);';
      edit(marker,marker+'const ahead=transport(decide,catalog.key);');
      text='import {transport} from "../../tools/ready/transport.mjs";\n'+text;
      edit('...team.stats','...team.stats,...ahead.stats');
      edit('team.admit(response.lanes);','team.admit(response.lanes);generation.capacity=response.capacity;');
      edit('stride, place, team) {','stride, place, team, ahead, heap) {');
      edit('stride,leases.place,team);','stride,leases.place,team,ahead,heap);');
      edit('const keys = [...spans.keys()];','const keys = [...spans.keys()];if(!ahead.match(generation,spans))await ahead.withdraw();');
      edit('let bytes = new Uint8Array(await Blob.prototype.arrayBuffer.call(blob));',
        'const bytes=await ahead.consume(generation,key,spans.get(key),stride);');
      edit('      if (!proof) {',`      const grant=place(key,bytes);
      tail+=grant.micros;
      if (!proof) {
        const placed=heap().subarray(grant.ptr,grant.ptr+stride);
        if(placed.length!==stride||!(placed.buffer instanceof SharedArrayBuffer))throw Error('Unbound verification destination');`);
      edit('const verifiedLeaf=await verify(key,bytes);bytes=verifiedLeaf.bytes;', 'const verifiedLeaf=spans.get(key).verified??await verify(key,placed);');
      edit('const grant=place(key,bytes);known.set(key,grant);tail+=grant.micros;', 'known.set(key,grant);');
      edit('return {keys,verified,hashMicros,restoreMicros:',`ahead.stats.transportWaitMicros+=Math.round((lastRead-started)*1000);
  return {keys,verified,hashMicros,restoreMicros:`);
      edit('    leases.demand(tensor,selected);',`    if(ahead.pending&&(!missing.length||role!=='expert'||!sources.has(tensor)))await ahead.withdraw();
    leases.demand(tensor,selected);`);
      edit('    } finally {\n      leases.finish();',`      if(role==='expert')ahead.extend(generation,route,offsets,stride,payloads,team);
    } finally {
      leases.finish();`);
      break;
    }
    case 'lane.mjs':
      edit('data:{bytes,id}', 'data:{bytes,id,source}');
      edit('await payloadReady;',`await payloadReady;
    if(source){
      bytes=new Uint8Array(await Blob.prototype.arrayBuffer.call(source));
      if(bytes.byteLength!==source.size)throw Error('Incomplete expert read');
    }`);
      edit('self.postMessage({id,payload,bytes,micros},[bytes.buffer]);',
        `if(source)self.postMessage({id,payload,micros,buffer:bytes.buffer},[bytes.buffer]);
    else self.postMessage({id,payload,micros,size:bytes.byteLength,offset:bytes.byteOffset});`);
      break;
    case 'lanes.mjs':{
      edit('proofLanes:0','sharedProofJobs:0,sharedProofBytes:0,concurrentProofJobs:0,concurrentProofBytes:0,proofLanes:0');
      edit('const lanes=[];', 'const lanes=[];let nonce=0;');
      edit('const id=++stats.proofJobs;', 'const id=++nonce;stats.proofJobs++;');
      edit('const task=lane.pending;',`const task=lane.pending;
      if(task?.key){
        if(data?.id!==task.id||data.error||!(data.buffer instanceof ArrayBuffer)||data.buffer.byteLength!==task.size||
           !Number.isSafeInteger(data.micros)||data.micros<0||typeof data.payload!=="string"||!equalKappa(data.payload,task.key)){
          stop(Error('Invalid concurrent proof'));return;
        }
        lane.pending=null;
        stats.concurrentProofBytes+=task.size;
        stats.concurrentProofJobs++;
        stats.proofJobs++;
        task.resolve({verified:task.key,buffer:data.buffer,micros:data.micros});
        return;
      }`);
      edit('return {stats,admit,batch,stop};',`function prepare(key,source){
    if(failure)throw failure;
    const lane=lanes.find(l=>!l.pending);
    if(!lane)return;
    const {promise,resolve,reject}=Promise.withResolvers();
    const id=++nonce;
    lane.pending={key,id,size:source.size,resolve,reject};
    try{lane.worker.postMessage({id,source});}catch(error){stop(error);}
    return promise;
  }
  return {stats,admit,batch,stop,prepare};`);
      const validation=text.slice(text.indexOf('!(data.bytes instanceof'),text.lastIndexOf('!Number.isSafeInteger(data.micros)'));
      assert(validation.includes('task.size'));
      edit(validation,'data.size!==task.size||data.offset!==task.offset||');
      edit('stats.proofReturns++;','');
      edit('stats.proofReturnBytes+=task.size;','');
      edit('lane.pending={id,size,resolve,reject};','lane.pending={id,size,offset:bytes.byteOffset,resolve,reject};');
      edit('lane.worker.postMessage({id,bytes},[bytes.buffer]);','lane.worker.postMessage({id,bytes});');
      edit('stats.proofTransfers++;','stats.sharedProofJobs++;');
      edit('stats.proofBytes+=size;','stats.sharedProofBytes+=size;');
      break;
    }
  }
  return text;
}
export async function prelude(format='iife',extend){
  const artifact=program();
  const lane=(await build({stdin:{contents:specialize('lane.mjs',readFileSync('tools/pins/lane.mjs','utf8')),
    resolveDir:resolve('tools/pins')},bundle:true,minify:true,write:false})).outputFiles[0].text;
  const edits={};
  const plugins=[{name:'route',setup(b){
    extend?.modules(b);
    b.onLoad({filter:/\/(src\/prism\/(gather|residency|placement|cells|executable)|tools\/pins\/(lanes|resolve))\.mjs$/},({path})=>{
      const name=basename(path);
      let contents=specialize(name,path.includes('/tools/pins/')?readFileSync(path,'utf8'):transform(path,artifact,lane));
      if(extend)contents=extend.lower(name,contents);
      edits[name]=identity(contents);
      return {contents,loader:'js'};
    });
  }}];
  const result=await build({entryPoints:[resolve('src/prism/gather.mjs')],bundle:true,format,
    minify:true,write:false,plugins,globalName:format==='iife'?'PrismFrame':undefined});
  assert.deepEqual(Object.keys(edits).sort(),['cells','executable','gather','lanes','placement','residency','resolve'].map(k=>k+'.mjs'));
  return result.outputFiles[0].text;
}
export function bind(module,prior,next,baseline=previous){
  const marker=/^var LLAMA_CPP_WORKER_CODE = (.+);$/m;
  const previousWorker=JSON.parse(module.match(marker)[1]);
  assert.equal(hash(module),baseline.worker.moduleSha256);
  assert.equal(hash(previousWorker),baseline.worker.workerSha256);
  assert.equal(hash(prior),baseline.binding.operand.prelude);
  assert(previousWorker.startsWith(prior));
  const worker=next+previousWorker.slice(prior.length);
  const output=module.replace(marker,()=> 'var LLAMA_CPP_WORKER_CODE = '+JSON.stringify(worker)+';');
  return {output,proof:{...baseline.worker,moduleSha256:hash(output),workerSha256:hash(worker)}};
}
