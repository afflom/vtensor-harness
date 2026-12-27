// Controlled overlap experiment on an immutable local GGUF. This exercises
// the worker gather, separately from deployed browser discovery.
import {fixturePool} from './fixture-pool.mjs';
import assert from 'node:assert/strict';
import {open} from 'node:fs/promises';
import {filenames} from './probe-browser.mjs';
import {checkpointHeaders} from './checkpoint-headers.mjs';
import {blockInventory,extents,prediction} from '../src/prism/nextn.mjs';
import {expertWidth} from '../src/prism/context.mjs';
import {product} from '../src/prism/qwen.mjs';
import {address,modelKappa} from '../src/prism/admission.mjs';
import {viewAddress} from '../src/prism/transport.mjs';
import catalog from '../prism/experts.json' with {type:'json'};
import {tensorGather} from '../src/prism/gather.mjs';
import {payloadKappa} from '../src/prism/payload.mjs';

assert.equal(address(catalog),product.catalog);
assert.equal(catalog.root,product.root);
const headers=await checkpointHeaders(process.argv[2]);
const width=expertWidth(headers[0].header,product.architecture);
const blocks=blockInventory(headers[0].header);
const active=new Map(),names=new Set();
for(const [i,{header,size}] of headers.entries()){
  for(const {t,start,bytes} of extents(header,size,names)){
    if(!blocks.deferred(i,t,start,bytes)) active.set(t.name,bytes);
  }
}
assert.deepEqual(blocks.finish(),prediction.roles);
const candidates=catalog.shards.flatMap(({entries},shard)=>entries.filter(e=>active.has(e.name)).map(entry=>({shard,...entry})));
const {shard,name,start,stride,leaves}=candidates.reduce((best,t)=>t.stride>best.stride?t:best);
const digestSize=Buffer.from(catalog.shards[shard].fixed.split(':')[1],'hex').length;
const hashes=Buffer.from(leaves,'base64');
const units=hashes.length/digestSize;
assert.ok(Number.isSafeInteger(units));
const leaf=i=>'blake3:'+hashes.subarray(i*digestSize,(i+1)*digestSize).toString('hex');
const header=headers[shard].header;
assert.equal(start,header.dataStart+header.tensors.find(t=>t.name===name).offset);
// Node's file-backed Blob can truncate a multi-GiB shard. Read one catalog
// tensor by absolute offset. This fixture's source storage is outside the tally.
const file=await open(filenames[shard],'r');
const length=stride*units;
assert.equal(active.get(name),length);
const source=await (async()=>{
  try{
    const bytes=Buffer.allocUnsafe(length);
    for(let i=0;i<length;){
      const {bytesRead}=await file.read(bytes,i,length-i,start+i);
      assert.ok(bytesRead);
      i+=bytesRead;
    }
    return new Blob([bytes]);
  } finally {await file.close();}
})();
const batches=[];
const distinct=new Set();
for(let i=0;i<units && distinct.size<2*width;i++){
  const key=leaf(i);
  if(distinct.has(key)) continue;
  distinct.add(key);
  batches.push(start+i*stride);
}
assert.equal(batches.length,2*width);
const {pool,heap,refs,view}=fixturePool(width*stride,width);
let opened=false,confirmation;
const gather=tensorGather(async (id,offsets,step,role)=>{
  const frames=offsets.map(offset=>{
    const payload=leaf((offset-start)/step);
    return {payload,view:viewAddress(payload,id,offset,step,role)};
  });
  const batch={start,length,retention:width,frames};
  if(!opened) batch.source=source;
  opened=true;
  return batch;
},receipt=>{confirmation=receipt;},pool);
const measurements=[];
let previous=[];
for(const offsets of [batches.slice(0,width),batches.slice(width),batches.slice(width),batches.slice(0,width)]){
  refs.fill(0);
  confirmation=undefined;
  await gather(name,start,offsets,stride,'expert',()=>heap,0);
  const {materialized,residentBytes,count,installedBytes,descriptorBytes}=confirmation;
  for(const [i,off] of offsets.entries()){
    assert.equal(payloadKappa(view(i,stride)),leaf((off-start)/stride));
  }
  if (!installedBytes) assert.deepEqual([...refs],previous);
  previous=[...refs];
  measurements.push({verifiedBytes:(materialized?.verified.length??0)*stride,
    readBytes:(materialized?.keys.length??0)*stride,
    retainedBytes:residentBytes,installedBytes,descriptorBytes,logicalBytes:count*stride,
    ...pool.stats()});
}
const [first,replacement,hit,restored]=measurements;
assert.equal(first.retainedBytes,width*stride);
assert.equal(replacement.poolRetiredBytes,width*stride);
assert.equal(hit.readBytes,0);
assert.equal(hit.installedBytes,0);
assert.equal(hit.logicalBytes,width*stride);
assert.equal(restored.installedBytes,width*stride);
assert.equal(restored.verifiedBytes,0);
assert.equal(restored.poolAllocations,first.poolAllocations);
assert.equal(restored.poolPressure,0);
console.log(JSON.stringify({modelKappa,weights:product.root,name,width,stride,first,replacement,hit,restored},null,2));
