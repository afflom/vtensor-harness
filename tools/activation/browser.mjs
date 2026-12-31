import {dictionary} from '../../native/continuous/model.mjs';
import {resolveExtents} from '../../native/activation/domain.mjs';
import {evidencePool} from './snapshots.mjs';
import catalog from '../../prism/experts.json' with {type:'json'};
import graph from '../../prism/harness-model.json' with {type:'json'};
import manifest from '../../prism/qwen.json' with {type:'json'};
import {workers} from '../../src/prism/provider.mjs';
import program from 'prism:extent-verifier';

const {paging}=graph.facets.desiredState.execution;
const definitions=dictionary.fixed.map((ranges,coordinate)=>({
  coordinate,ranges,kappa:catalog.shards[coordinate].fixed,
  bytes:ranges.reduce((size,[a,b])=>size+b-a,0)
}));

// The invocation owns only a handle to the complement. Blob views remain
// browser backed. No shard ArrayBuffer or JS payload goes through postMessage.
function attest({source,ranges},signal){
  signal.throwIfAborted();
  const dense=new Blob(ranges.map(([start,end])=>Blob.prototype.slice.call(source,start,end)));
  const url=URL.createObjectURL(new Blob([program],{type:'text/javascript'}));
  let worker,cancel;
  return new Promise((resolve,reject)=>{
    worker=new Worker(url);
    cancel=()=>reject(signal.reason);
    signal.addEventListener('abort',cancel,{once:true});
    worker.onerror=worker.onmessageerror=()=>reject(Error('Verification worker failed'));
    worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data);
    worker.postMessage(dense);
  }).finally(()=>{
    if(cancel)signal.removeEventListener('abort',cancel);
    worker?.terminate();
    URL.revokeObjectURL(url);
  });
}
let pool;
export async function verifyExtents(blobs,source,expected,signal){
  if(source!==catalog||expected.root!==dictionary.root||expected.count!==dictionary.units||
      expected.catalog!==paging.catalog||blobs.length!==definitions.length)
    throw Error('Unbound operand dictionary');
  const requests=definitions.map((item,i)=>{
    if(!(blobs[i] instanceof Blob)||blobs[i].size!==manifest.shards[i].bytes)
      throw Error('Wrong checkpoint extent');
    return {...item,source:blobs[i]};
  });
  const width=workers(navigator.hardwareConcurrency);
  pool??=evidencePool(width,attest);
  const receipts=await resolveExtents(requests,width,signal,(request,_,scope)=>pool(request,scope));
  return {experts:new Map(Array.from(dictionary.entries(),e=>[e.name,e])),
    verifiedBytes:receipts.reduce((sum,r)=>sum+r.bytes,0),catalog:expected.catalog};
}
