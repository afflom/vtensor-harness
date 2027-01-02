// Project a forward-only byte stream onto the same admitted physical runs
// as a local checkpoint. Source chunk boundaries have no tensor meaning.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {closeSync,fsyncSync,ftruncateSync,lstatSync,mkdirSync,mkdtempSync,openSync,
  renameSync,rmSync,writeFileSync,writeSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {link} from '../../prism/obligations/volume.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import checkpoint from '../../prism/qwen.json' with {type:'json'};
import {bundle,placement} from './encode.mjs';
import {checkPackage} from './check.mjs';

const sha=data=>createHash('sha256').update(data).digest('hex');

export async function download({url}){
  assert.equal(new URL(url).protocol,'https:');
  const response=await fetch(url);
  if(response.status!==200||!response.body||new URL(response.url).protocol!=='https:'){
    await response.body?.cancel();
    throw Error('Incomplete checkpoint response ('+response.status+')');
  }
  return response.body;
}

export async function projectStream(layout,source,deliver,expected=pin,model=checkpoint){
  assert.equal(sha(layout),expected.volume.layout,'Unrecognized placement');
  const plan=link(model,expected.volume,JSON.parse(layout));
  assert.equal(plan.relation,expected.relation);
  assert.equal(plan.headerBytes,expected.headerBytes);
  const headers=Buffer.alloc(plan.headerBytes);
  let cursor=0;
  for(const [i,{header,runs}] of plan.shards.entries()){
    const shard=model.shards[i],hash=createHash('sha256');
    let bytes=0,index=0,offset=runs[index][0];
    for await(const chunk of await source(shard)){
      assert(chunk instanceof Uint8Array&&chunk.length<=shard.bytes-bytes,'Invalid checkpoint extent');
      hash.update(chunk);
      let pos=0;
      if(bytes<header){
        pos=Math.min(header-bytes,chunk.length);
        headers.set(chunk.subarray(0,pos),cursor);
        cursor+=pos;
      }
      while(pos<chunk.length){
        const end=runs[index][1];
        const count=Math.min(end-offset,chunk.length-pos);
        deliver(offset,chunk.subarray(pos,pos+count));
        pos+=count;
        offset+=count;
        if(offset===end)offset=runs[++index]?.[0];
      }
      bytes+=chunk.length;
    }
    assert.equal(bytes,shard.bytes,'Short checkpoint stream');
    assert.equal(index,runs.length);
    assert.equal(hash.digest('hex'),shard.sha256,'Checkpoint digest mismatch');
  }
  assert.equal(cursor,headers.length);
  const catalog=Buffer.from(JSON.stringify({...plan,headers:sha(headers)}));
  assert.equal(catalog.length,expected.catalogBytes);
  assert.equal(sha(catalog),expected.catalog);
  return {catalog,headers};
}

// The pending image lives on the destination filesystem. The only
// publication step for its payload is a rename after verified readback.
export async function receive(destination,layout,source,expected=pin,model=checkpoint){
  assert.equal(lstatSync(destination,{throwIfNoEntry:false}),undefined,'Destination already exists');
  const pending=mkdtempSync(join(dirname(destination),'.prism-'));
  try{
    const fd=openSync(join(pending,'prism.img'),'wx',0o600);
    try{
      ftruncateSync(fd,expected.volume.size);
      const {catalog,headers}=await projectStream(layout,source,(offset,range)=>{
        for(let pos=0;pos<range.length;){
          const n=writeSync(fd,range,pos,range.length-pos,offset+pos);
          assert(n>0,'Short image write');
          pos+=n;
        }
      },expected,model);
      fsyncSync(fd);
      const meta=join(pending,'site');
      mkdirSync(meta);
      writeFileSync(join(meta,'headers.bin'),headers,{flag:'wx'});
      writeFileSync(join(meta,'catalog.json'),catalog,{flag:'wx'});
    }finally{closeSync(fd);}
    const verified=checkPackage(pending,expected,model);
    return bundle(destination,folder=>{
      renameSync(pending,folder);
      return verified;
    });
  }finally{rmSync(pending,{force:true,recursive:true});}
}
if(import.meta.main){
  assert.equal(process.argv.length,3,'Usage: node tools/image/stream.mjs NEW_BUNDLE');
  console.log(JSON.stringify(await receive(resolve(process.argv[2]),placement(),download),null,2));
}
