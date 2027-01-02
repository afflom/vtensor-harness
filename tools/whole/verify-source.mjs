// Independent transfer-time audit. Never use this receipt instead of
// the browser's fixed and selected-extent checks at consumption.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReadStream,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {whole} from '../../prism/obligations/whole.mjs';
import manifest from '../../prism/qwen.json' with {type:'json'};

export async function inspect(dir,model=manifest){
  const {root,slots}=whole(model);
  assert(lstatSync(dir).isDirectory());
  function snapshot(){
    return slots.map(({name,bytes})=>{
      const st=lstatSync(join(dir,name),{bigint:true});
      assert(st.isFile()&&st.size===BigInt(bytes),'Invalid source extent');
      const {ino,dev,size,mtimeNs,ctimeNs}=st;
      return {ino,dev,size,mtimeNs,ctimeNs};
    });
  }
  const initial=snapshot(),sources=[];
  for(const [i,{name,bytes}] of slots.entries()){
    const hash=createHash('sha256');
    let count=0;
    for await(const chunk of createReadStream(join(dir,name))){
      hash.update(chunk);
      count+=chunk.length;
    }
    const sha256=hash.digest('hex');
    assert.equal(count,bytes);
    assert.equal(sha256,model.shards[i].sha256,'Shard digest mismatch');
    sources.push({bytes,sha256});
  }
  assert.deepEqual(snapshot(),initial,'Source changed during audit');
  return {root,sources};
}
if(import.meta.main)console.log(JSON.stringify(await inspect(process.argv[2]),null,2));
