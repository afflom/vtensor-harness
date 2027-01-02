// Resolve the same pinned coordinates as mountVolume. Use positional I/O
// here because Node's file-backed Blob length can wrap above 4 GiB.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {getDefaultHighWaterMark} from 'node:stream';
import {createReadStream,openSync,closeSync,fstatSync,readFileSync,readSync,statSync} from 'node:fs';
import {mkdir,open,rm} from 'node:fs/promises';
import {basename,join} from 'node:path';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import checkpoint from '../../prism/qwen.json' with {type:'json'};

function views(folder,expected,model){
  function pinned(file,size,digest){
    const path=join(folder,'site',file);
    assert.equal(statSync(path).size,size);
    const data=readFileSync(path);
    assert.equal(createHash('sha256').update(data).digest('hex'),digest);
    return data;
  }
  const plan=JSON.parse(pinned('catalog.json',expected.catalogBytes,expected.catalog));
  assert.deepEqual(plan.volume,expected.volume);
  assert.equal(plan.volume.root,model.root);
  assert.equal(plan.relation,expected.relation);
  assert.equal(plan.shards.length,model.shards.length);
  const headers=pinned('headers.bin',expected.headerBytes,plan.headers);
  const scratch=Buffer.allocUnsafe(getDefaultHighWaterMark(false));
  let offset=0;
  const streams=plan.shards.map(({header,runs})=>{
    const prefix=headers.subarray(offset,offset+header);
    offset+=header;
    return function*(){
      const fd=openSync(join(folder,'prism.img'),'r');
      try{
        const before=fstatSync(fd,{bigint:true});
        assert(before.isFile()&&before.size===BigInt(plan.volume.size));
        yield prefix;
        for(const [start,end] of runs){
          for(let pos=start;pos<end;){
            const n=readSync(fd,scratch,0,Math.min(scratch.length,end-pos),pos);
            assert(n>0,'Short operand read');
            // Each write or hash update consumes the range synchronously
            // or awaits completion before the next read reuses scratch.
            yield scratch.subarray(0,n);
            pos+=n;
          }
        }
        const after=fstatSync(fd,{bigint:true});
        for(const key of ['size','ctimeNs','mtimeNs'])assert.equal(after[key],before[key]);
      }finally{closeSync(fd);}
    };
  });
  assert.equal(offset,headers.length);
  return streams;
}
export async function recover(folder,destination,expected=pin,model=checkpoint){
  const streams=views(folder,expected,model);
  if(destination!==undefined)await mkdir(destination,{mode:0o700});
  try{
    const results=[];
    for(const [i,stream] of streams.entries()){
      const shard=model.shards[i],name=basename(new URL(shard.url).pathname);
      const hash=createHash('sha256');
      let bytes=0;
      const digest=chunk=>{hash.update(chunk);bytes+=chunk.length;};
      if(destination===undefined){
        for(const chunk of stream())digest(chunk);
      }else{
        const path=join(destination,name);
        const out=await open(path,'wx',0o600);
        try{
          for(const chunk of stream()){
            for(let pos=0;pos<chunk.length;){
              const {bytesWritten}=await out.write(chunk,pos,chunk.length-pos);
              assert(bytesWritten>0,'Short checkpoint write');
              pos+=bytesWritten;
            }
          }
          await out.sync();
        }finally{await out.close();}
        for await(const chunk of createReadStream(path))digest(chunk);
      }
      const sha256=hash.digest('hex');
      assert.equal(bytes,shard.bytes);
      assert.equal(sha256,shard.sha256,'Recovered checkpoint digest mismatch');
      results.push({name,bytes,sha256});
    }
    return results;
  }catch(error){
    if(destination!==undefined)await rm(destination,{recursive:true,force:true});
    throw error;
  }
}
if(import.meta.main){
  assert([3,4].includes(process.argv.length),'Usage: recover.mjs MODEL_FOLDER [NEW_CHECKPOINT_DIR]');
  console.log(JSON.stringify(await recover(...process.argv.slice(2)),null,2));
}
