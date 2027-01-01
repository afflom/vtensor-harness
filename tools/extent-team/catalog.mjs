import assert from 'node:assert/strict';
import {open} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {partition} from './partition.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {createVerifier} from '../../src/prism/payload.mjs';
import {filenames} from '../probe-browser.mjs';
import {product} from '../../src/prism/qwen.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import parent from '../../prism/segments/catalog.json' with {type:'json'};
import placements from '../../prism/placement/observations.json' with {type:'json'};

// An exact transfer binds a full fixed loader frame without an extra buffer.
// Splitting by its admitted extent never changes which bytes must be proved.
const exact=placements.filter(p=>p.frames===p.exactFrames&&p.forwardedBytes===p.delivered);
assert(exact.length&&new Set(exact.map(p=>p.largest)).size===1);
const transfer=exact[0].largest;
const {key,...binding}=parent;
assert.equal(identity(binding),key);
assert.equal(parent.root,product.root);
export async function derive(stream,{ranges,kappa},width){
  const full=await createVerifier(),part=await createVerifier(),proofs=[];
  for(const [start,end] of partition(ranges,width)){
    part.begin();
    let pos=start;
    for await(const bytes of stream(start,end)){
      assert(bytes instanceof Uint8Array&&bytes.length&&pos+bytes.length<=end);
      full.update(bytes);
      part.update(bytes);
      pos+=bytes.length;
    }
    assert.equal(pos,end);
    proofs.push(part.finish());
  }
  assert.equal(full.finish(),kappa,'Fixed complement mismatch');
  return proofs;
}
export function validate({key:seal,...record}){
  assert.equal(identity(record),seal);
  assert.equal(record.parent,key);
  assert.equal(record.transfer,transfer);
  assert.equal(record.shards.length,parent.shards.length);
  const jobs=[];
  for(const [shard,{ranges}] of parent.shards.entries()){
    const parts=partition(ranges,transfer),proofs=record.shards[shard];
    assert.equal(parts.length,proofs.length);
    for(const [index,[start,end]] of parts.entries()){
      const kappa=proofs[index];
      assert.match(kappa,/^blake3:[a-f0-9]{64}$/);
      jobs.push({shard,coordinate:jobs.length,start,bytes:end-start,kappa});
    }
  }
  assert(jobs.length);
  return jobs.sort((a,b)=>b.bytes-a.bytes);
}
export async function compile(){
  const shards=[];
  for(const [i,entry] of parent.shards.entries()){
    const file=await open(filenames[i],'r');
    try{
      const before=await file.stat({bigint:true});
      assert.equal(before.size,BigInt(product.shards[i].bytes));
      const source=(start,end)=>createReadStream(null,{fd:file.fd,start,end:end-1,autoClose:false});
      shards.push(await derive(source,entry,transfer));
      const after=await file.stat({bigint:true});
      for(const field of ['dev','ino','size','mtimeNs','ctimeNs'])assert.equal(after[field],before[field]);
    }finally{await file.close();}
  }
  const record={parent:key,transfer,shards};
  return {...record,key:identity(record)};
}
if(import.meta.main){
  const record=await compile();
  const jobs=validate(record);
  console.log(record.key,jobs.length,jobs.reduce((s,j)=>s+j.bytes,0));
  writeRecord(process.argv[2],record);
}
