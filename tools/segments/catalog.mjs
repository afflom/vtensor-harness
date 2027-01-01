// Commit the clear complement and each indexed verification segment in
// the same pass that authenticates the original ordered fixed stream.
import assert from 'node:assert/strict';
import {open} from 'node:fs/promises';
import {identity} from '../../src/prism/intent.mjs';
import {createVerifier,payloadKappa,payloadReady} from '../../src/prism/payload.mjs';
import {dictionary} from '../../native/continuous/model.mjs';
import {tensorRole,product} from '../../src/prism/qwen.mjs';
import {filenames} from '../probe-browser.mjs';
import {importTrunk} from '../import-trunk.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import manifest from '../../prism/experts.json' with {type:'json'};
import reference from '../../prism/trunk.json' with {type:'json'};
import verifier from '../../prism/verifier.json' with {type:'json'};

export function partition(ranges,selected,width){
  const fixed=[],segments=[];
  let i=0,last=0;
  for(const [a,b] of ranges){
    assert(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=last&&b>a);
    let cursor=a;
    while(i<selected.length&&selected[i].offset<b){
      const {offset,bytes,shape,name,address}=selected[i++];
      const units=shape.at(-1),stride=bytes/units;
      assert(Number.isSafeInteger(units)&&units>0&&Number.isSafeInteger(stride)&&stride>0);
      assert(cursor<=offset&&offset+bytes<=b);
      if(cursor<offset)fixed.push([cursor,offset]);
      // One complete verifier input, rounded down to a whole number of
      // independently executable rows. A larger row is indivisible.
      const block=Math.max(1,Math.floor(width/stride))*stride;
      segments.push({name,address,offset,bytes,stride,block,units});
      cursor=offset+bytes;
    }
    if(cursor<b)fixed.push([cursor,b]);
    last=b;
  }
  assert.equal(i,selected.length);
  return {fixed,segments};
}
export async function derive(stream,ranges,selected,width,expected){
  const {fixed,segments}=partition(ranges,selected,width);
  if(!segments.length)return {ranges:fixed,kappa:expected,segments};
  const parent=await createVerifier(),remaining=await createVerifier();
  const index=[];
  const ordered=[...fixed.map(([offset,end])=>({offset,bytes:end-offset})),...segments].sort((a,b)=>a.offset-b.offset);
  let total=0;
  for(const item of ordered){
    const {offset,bytes,block}=item;
    const window=block&&new Uint8Array(block);
    let used=0;
    const publish=()=>{
      const digest=payloadKappa(window.subarray(0,used));
      index.push(Buffer.from(digest.slice(digest.indexOf(':')+1),'hex'));
      used=0;
    };
    let seen=0;
    for await(const view of stream(offset,offset+bytes)){
      seen+=view.length;
      parent.update(view);
      if(!block)remaining.update(view);
      else for(let at=0;at<view.length;){
        const n=Math.min(view.length-at,block-used);
        window.set(view.subarray(at,at+n),used);
        used+=n;at+=n;
        if(used===block)publish();
      }
    }
    if(used)publish();
    assert.equal(seen,bytes);
    total+=seen;
  }
  assert.equal(total,ranges.reduce((n,[a,b])=>n+b-a,0));
  assert.equal(parent.finish(),expected,'Original fixed digest mismatch');
  return {ranges:fixed,kappa:remaining.finish(),segments,leaves:Buffer.concat(index).toString('base64')};
}
export async function compile(build){
  await payloadReady;
  const {spec,report}=await importTrunk(build);
  assert.deepEqual(report,reference);
  const shards=[];
  for(const [i,shard] of product.shards.entries()){
    const rows=spec.operands.filter(w=>w.source===shard.sha256&&tensorRole(w.name)?.kind==='row');
    const file=await open(filenames[i],'r');
    try{
      const before=await file.stat({bigint:true});
      assert.equal(before.size,BigInt(shard.bytes));
      const stream=(start,end)=>file.createReadStream({start,end:end-1,autoClose:false});
      shards.push(await derive(stream,dictionary.fixed[i],rows,verifier.width,manifest.shards[i].fixed));
      const after=await file.stat({bigint:true});
      for(const key of ['ino','dev','size','mtimeNs','ctimeNs'])assert.equal(before[key],after[key]);
    }finally{await file.close();}
  }
  const contract={root:product.root,dictionary:dictionary.key,operands:report.operands,verifier:verifier.source,shards};
  assert(shards.some(s=>s.segments.length));
  return {...contract,key:identity(contract)};
}
if(import.meta.main){
  const [build,file]=process.argv.slice(2);
  const plan=await compile(build);
  writeRecord(file,plan);
  console.log(plan.key,plan.shards.map(({segments,leaves})=>[segments.length,leaves?.length]));
}
