import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtempSync,rmSync,readdirSync,readFileSync} from 'node:fs';
import {link} from '../prism/obligations/volume.mjs';
import {download,projectStream,receive} from '../tools/image/stream.mjs';
import {recover} from '../tools/image/recover.mjs';
import {mountVolume} from '../src/prism/volume.mjs';
const sha=data=>createHash('sha256').update(data).digest('hex');
const bodies=['abxyz','uvw','c123'];
const model={root:'fixture',shards:bodies.map((body,i)=>({
  url:'https://example.org/'+i+'.gguf',bytes:body.length,sha256:sha(body)
}))};
const graph={sources:bodies.map(sha),regions:[[0,2,2,2],[2,0,2,1],[3,1,0,3],[6,2,1,1],[7,0,3,2]]};
const layout=Buffer.from(JSON.stringify(graph));
const volume={root:model.root,layout:sha(layout),start:4,bytes:9,size:18};
const plan=link(model,volume,graph);
const catalog=JSON.stringify({...plan,headers:sha('abc')});
const pin={root:model.root,volume,catalog:sha(catalog),catalogBytes:catalog.length,headerBytes:3,relation:plan.relation};
function temp(t){
  const path=mkdtempSync(join(tmpdir(),'prism-download-'));
  t.after(()=>rmSync(path,{recursive:true,force:true}));
  return path;
}
test('every split of each streamed shard induces the same physical runs and headers',async()=>{
  for(let i=0;i<=bodies[0].length;i++)for(let j=0;j<=bodies[1].length;j++)for(let k=0;k<=bodies[2].length;k++){
    const dest=Buffer.alloc(volume.size);
    const source=s=>{
      const index=model.shards.indexOf(s),data=Buffer.from(bodies[index]),split=[i,j,k][index];
      return [data.subarray(0,split),data.subarray(split)];
    };
    const meta=await projectStream(layout,source,(start,chunk)=>dest.set(chunk,start),pin,model);
    assert.equal(meta.headers.toString(),'abc');
    assert.equal(meta.catalog.toString(),catalog);
    assert.equal(dest.subarray(4,13).toString(),'23xuvw1yz');
  }
});
test('streamed bundle mounts, recovers, and never needs source files',async t=>{
  const path=temp(t),dest=join(path,'offline'),folder=join(dest,'model');
  const order=[];
  t.mock.method(globalThis,'fetch',async url=>{
    const i=model.shards.findIndex(s=>s.url===url);
    order.push(i);
    return {url,status:200,body:new Response(bodies[i]).body};
  });
  const result=await receive(dest,layout,download,pin,model);
  assert.deepEqual(order,bodies.map((_,i)=>i));
  assert.deepEqual(readdirSync(path),['offline']);
  assert.deepEqual(readdirSync(folder).sort(),['certificate.json','prism.img','site']);
  const blob=name=>new Blob([readFileSync(join(folder,name))]);
  const views=await mountVolume(model,blob('prism.img'),blob('site/catalog.json'),blob('site/headers.bin'),pin);
  assert.deepEqual(await Promise.all(views.map(v=>v.text())),bodies);
  assert.deepEqual((await recover(folder,undefined,pin,model)).map(s=>s.sha256),graph.sources);
  await assert.rejects(receive(dest,layout,download,pin,model),/already exists/);
  assert.deepEqual(order,bodies.map((_,i)=>i));
  assert.deepEqual(JSON.parse(readFileSync(join(folder,'certificate.json'))),result.certificate);
});
test('invalid streams stop before the next dependency and release pending storage',async t=>{
  const path=temp(t);
  for(const body of ['','abxy','abxyZ','abxyz!']){
    let opened=0;
    await assert.rejects(receive(join(path,'offline'),layout,()=>{
      opened++;
      return new Response(body).body;
    },pin,model),/extent|Short|digest/);
    assert.equal(opened,1);
    assert.deepEqual(readdirSync(path),[]);
  }
  await assert.rejects(receive(join(path,'offline'),layout,async function*(){
    yield Buffer.from('ab');
    throw Error('disconnected');
  },pin,model),/disconnected/);
  assert.deepEqual(readdirSync(path),[]);
});
test('an HTTP error, partial response or downgraded target cannot be a source',async t=>{
  let cancelled=0;
  const replies=[{status:404},{status:206},{status:200,url:'http://example.org'}];
  t.mock.method(globalThis,'fetch',async url=>({url,...replies.shift(),body:{cancel(){cancelled++;}}}));
  while(replies.length)await assert.rejects(download(model.shards[0]),/Incomplete/);
  assert.equal(cancelled,3);
});
