import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {link} from '../prism/obligations/volume.mjs';
import {mountVolume} from '../src/prism/volume.mjs';
const hash=data=>createHash('sha256').update(data).digest('hex');
function example(){
  const model={root:'model',shards:[{sha256:'first',bytes:5},{sha256:'second',bytes:4}]};
  const volume={root:model.root,start:1,bytes:6,size:8};
  const graph={sources:['first','second'],regions:[[0,1,3,1],[1,0,2,2],[3,0,4,1],[4,1,1,2]]};
  const plan=link(model,volume,graph);
  const directory=JSON.stringify({...plan,headers:hash('HIJ')});
  const pin={root:model.root,catalogBytes:directory.length,catalog:hash(directory),relation:plan.relation,headerBytes:3};
  const args=[model,new Blob(['-fabcde+']),new Blob([directory]),new Blob(['HIJ']),pin];
  return {model,volume,graph,plan,args};
}
test('an exact inverse preserves shard order, logical offsets, headers and adjacent views',async()=>{
  const {plan,args}=example();
  assert.deepEqual(plan.shards,[{header:2,runs:[[2,5]]},{header:1,runs:[[5,7],[1,2]]}]);
  const views=await mountVolume(...args);
  assert.deepEqual(await Promise.all(views.map(v=>v.text())),['HIabc','Jdef']);
});
test('physical and logical coverage are verified independently',()=>{
  for(const alter of [
    g=>g.sources.reverse(),g=>g.regions.pop(),g=>g.regions.reverse(),
    g=>g.regions[0][0]++,g=>g.regions[2][0]--,g=>g.regions[0][1]++,
    g=>g.regions[2][2]--,g=>g.regions[1][2]--,g=>g.regions[0][2]++,
    g=>g.regions[3][3]++,g=>g.regions[2][3]=0,g=>g.regions[0][3]=NaN,
    g=>g.regions[1][1]=0.5,g=>g.regions[1][2]=Number.MAX_SAFE_INTEGER
  ]){
    const {model,volume,graph}=example();
    alter(graph);
    assert.throws(()=>link(model,volume,graph));
  }
});
test('metadata replacement, truncated file and revoked request fail before publication',async()=>{
  for(const alter of [
    a=>a[0].root='other',a=>a[1]=a[1].slice(1),
    a=>a[2]=new Blob(['!',a[2].slice(1)]),a=>a[3]=new Blob(['XIJ']),
    a=>a[4].relation='other',a=>a.push(AbortSignal.abort())
  ]){
    const {args}=example();
    alter(args);
    await assert.rejects(mountVolume(...args));
  }
});
test('changing storage can only affect views of that physical snapshot',async()=>{
  const {args}=example();
  const original=await mountVolume(...args);
  args[1]=new Blob(['-fxyzde+']);
  const changed=await mountVolume(...args);
  assert.equal(await original[0].text(),'HIabc');
  assert.equal(await changed[0].text(),'HIxyz');
  assert.equal(await changed[1].text(),await original[1].text());
});
