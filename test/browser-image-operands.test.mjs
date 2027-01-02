import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync,openSync,writeSync,closeSync,truncateSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {imageOperands} from '../tools/image/operands.mjs';
import {link} from '../prism/obligations/volume.mjs';

const sha=x=>createHash('sha256').update(x).digest('hex');
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'prism-position-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const body='Hxyz',model={root:'test',shards:[{bytes:body.length,sha256:sha(body)}]};
  // A sparse file above the 32-bit boundary with a decoy at the wrapped offset.
  const start=2**32;
  const graph={sources:[sha(body)],regions:[[0,0,2,2],[2,0,1,1]]};
  const volume={root:model.root,start,size:start+3,bytes:3};
  const plan=link(model,volume,graph);
  const catalog=JSON.stringify({...plan,headers:sha('H')});
  const pin={volume,catalog:sha(catalog),catalogBytes:catalog.length,relation:plan.relation,headerBytes:1};
  const image=join(root,'prism.img'),header=join(root,'site/headers.bin');
  mkdirSync(join(root,'site'));
  writeFileSync(header,'H');
  writeFileSync(join(root,'site/catalog.json'),catalog);
  const fd=openSync(image,'wx');
  try{
    writeSync(fd,Buffer.from('bad'));
    writeSync(fd,Buffer.from('yzx'),0,3,start);
  }finally{closeSync(fd);}
  return {mount:()=>imageOperands(root,pin,model),header,image};
}

test('linked oracles borrow discontinuous ranges above 4 GiB in source order',async t=>{
  const {mount}=fixture(t);
  const [shard]=mount().shards;
  assert.equal(await shard.prefix.text(),'H');
  const source=await shard.acquire();
  try{
    const result=Buffer.alloc(shard.size-1);
    let pos=0;
    while(pos<result.length){
      const {bytesRead}=await source.read(result,pos,result.length-pos,1+pos);
      assert(bytesRead>0);
      pos+=bytesRead;
    }
    assert.equal(result.toString(),'xyz');
    for(const start of [0,1.5,shard.size-1])assert.throws(()=>source.read(result,0,result.length,start));
  }finally{await source.close();}
});

test('pinned metadata and complete image extent are mandatory',async t=>{
  const {mount,image,header}=fixture(t);
  const [shard]=mount().shards;
  truncateSync(image,3);
  await assert.rejects(shard.acquire());
  writeFileSync(header,'X');
  assert.throws(mount);
});
