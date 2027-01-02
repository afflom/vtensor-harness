import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {link} from '../prism/obligations/volume.mjs';
import {imageSource} from '../src/prism/image-source.mjs';
import {certify} from '../tools/image/pack.mjs';

const digest=data=>createHash('sha256').update(data).digest('hex');
function fixture(){
  const shards=['Axyz','B123'].map((s,i)=>({bytes:s.length,sha256:digest(s),url:'urn:test:'+i}));
  const model={root:'fixture',shards,size:8,url:shards[0].url};
  const volume={root:model.root,start:1,bytes:6,size:8};
  const plan=link(model,volume,{sources:shards.map(s=>s.sha256),
    regions:[[0,1,2,2],[2,0,1,1],[3,1,1,1],[4,0,2,2]]});
  const data={'headers.bin':'AB','prism.img':'!23x1yz!'};
  data['catalog.json']=JSON.stringify({...plan,headers:digest(data['headers.bin'])});
  const pin={root:model.root,volume,relation:plan.relation,headerBytes:plan.headerBytes,
    catalog:digest(data['catalog.json']),catalogBytes:data['catalog.json'].length};
  return {data,pin,model};
}
test('local snapshot supplies independent byte-exact logical views without any shard fetch',async()=>{
  const {model,pin,data}=fixture();
  const reads=[];
  const metadata=async key=>{reads.push(key);return new Blob([data[key]]);};
  const source=await imageSource(model,new Blob([data['prism.img']]),pin,metadata);
  assert.equal(source.url,model.url);
  assert.deepEqual(source.files.map(f=>f.metadata.originalURL),model.shards.map(s=>s.url));
  const first=await source.open();
  first.reverse();
  assert.deepEqual(await Promise.all((await source.open()).map(b=>b.text())),['Axyz','B123']);
  assert.deepEqual(reads.sort(),['catalog.json','headers.bin']);
  await assert.rejects(imageSource(model,new Blob(),pin,metadata));
  assert.equal(reads.length,2);
  data['headers.bin']='AC';
  await assert.rejects(imageSource(model,new Blob([data['prism.img']]),pin,metadata),/metadata/);
});
test('certification rejects an unused corrupt operand even when the directory and lengths match',t=>{
  const {model,pin,data}=fixture();
  const dir=mkdtempSync(join(tmpdir(),'image-'));
  t.after(()=>rmSync(dir,{recursive:true}));
  const verify=()=>certify(join(dir,'prism.img'),dir,pin,model);
  for(const [name,part] of Object.entries(data))writeFileSync(join(dir,name),part);
  assert.deepEqual(verify().sources,model.shards.map(({bytes,sha256})=>({bytes,sha256})));
  for(const [name,part] of Object.entries(data)){
    const pos=name==='prism.img'?part.indexOf('3'):0;
    writeFileSync(join(dir,name),part.slice(0,pos)+'?'+part.slice(pos+1));
    assert.throws(verify);
    writeFileSync(join(dir,name),part);
  }
});
