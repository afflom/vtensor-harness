import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync,existsSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {link} from '../prism/obligations/volume.mjs';
import {encode} from '../tools/image/encode.mjs';
import {recover} from '../tools/image/recover.mjs';
import {compare} from '../tools/image/compare.mjs';
import {checkPackage} from '../tools/image/check.mjs';
import {mountVolume} from '../src/prism/volume.mjs';
const sha=data=>createHash('sha256').update(data).digest('hex');
function fixture(t,base=0){
  const dir=mkdtempSync(join(tmpdir(),'browser-encode-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const contents=['aXYZ','bc123','d789'];
  const sources=contents.map((body,i)=>{
    const path=join(dir,'source-'+i);
    writeFileSync(path,body);
    return path;
  });
  const root='fixture';
  const model={root,shards:contents.map((data,i)=>({url:'https://example.org/model/'+i+'.gguf',bytes:data.length,sha256:sha(data)}))};
  const graph={sources:contents.map(sha),regions:[[0,1,2,2],[2,0,3,1],[3,2,1,3],[6,0,1,2],[8,1,4,1]]};
  const layout=Buffer.from(JSON.stringify(graph));
  const volume={root,layout:sha(layout),start:base+5,bytes:9,size:base+17};
  const plan=link(model,volume,graph);
  const catalog=JSON.stringify({...plan,headers:sha('abcd')});
  const pin={root,volume,catalog:sha(catalog),catalogBytes:catalog.length,headerBytes:4,relation:plan.relation};
  return {contents,layout,sources,dir:join(dir,'model'),pin,model};
}
test('browser-only image reconstructs every shard after the fixture sources are removed',async t=>{
  const {contents,layout,sources,dir,pin,model}=fixture(t);
  const receipt=encode(layout,sources,dir,pin,model);
  assert.equal(receipt.logicalBytes,contents.join('').length);
  assert.equal(compare(layout,sources,dir,pin,model).logicalBytes,receipt.logicalBytes);
  sources.forEach(path=>unlinkSync(path));
  assert.deepEqual(checkPackage(dir,pin,model),receipt);
  const read=name=>new Blob([readFileSync(join(dir,name))]);
  const image=read('prism.img');
  assert.equal(await image.text(),'\0'.repeat(5)+'12Z789XY3'+'\0'.repeat(3));
  const views=await mountVolume(model,image,read('site/catalog.json'),read('site/headers.bin'),pin);
  assert.deepEqual(await Promise.all(views.map(v=>v.text())),contents);
  const destination=join(dir,'..','recovered');
  const restored=await recover(dir,destination,pin,model);
  assert.deepEqual(restored.map(r=>readFileSync(join(destination,r.name),'utf8')),contents);
  await assert.rejects(recover(dir,destination,pin,model),/EEXIST/);
  assert.throws(()=>encode(layout,sources,dir,pin,model),/EEXIST/);
  assert.deepEqual(checkPackage(dir,pin,model),receipt);
  const corrupt=new Uint8Array(await image.arrayBuffer());
  corrupt[pin.volume.start]^=1;
  writeFileSync(join(dir,'prism.img'),corrupt);
  const bad=join(dir,'..','bad');
  await assert.rejects(recover(dir,bad,pin,model),/digest/);
  assert(!existsSync(bad));
  writeFileSync(join(dir,'prism.img'),new Uint8Array(await image.arrayBuffer()));
  writeFileSync(join(dir,'site/headers.bin'),'ABCD');
  assert.throws(()=>checkPackage(dir,pin,model));
});
test('failed conversions leave sources in place and no consumable package',t=>{
  const {layout,sources,dir,pin,model}=fixture(t);
  for(const [table,input,expected] of [[Buffer.from('[]'),sources,pin],[layout,sources.toReversed(),pin],
    [layout,sources,{...pin,catalog:sha('wrong')}],[layout,sources.slice(1),pin]]){
    assert.throws(()=>encode(table,input,dir,expected,model));
    assert(!existsSync(dir));
  }
  writeFileSync(sources[0],'aXY!');
  assert.throws(()=>encode(layout,sources,dir,pin,model),/digest/);
  assert(!existsSync(dir));
  assert(sources.every(path=>existsSync(path)));
});
test('browser projection agrees with the pinned provider and offline conversation',async()=>{
  const {verifyBundle}=await import('../tools/image/replay.mjs');
  await verifyBundle('prism/offline');
});

test('the file encoder and inverse preserve coordinates beyond the 32-bit address space',async t=>{
  const {contents,layout,sources,dir,pin,model}=fixture(t,2**32);
  const {logicalBytes}=encode(layout,sources,dir,pin,model);
  assert.equal(compare(layout,sources,dir,pin,model).logicalBytes,logicalBytes);
  const output=join(dir,'..','full-width');
  const measured=await recover(dir,undefined,pin,model);
  assert.deepEqual(await recover(dir,output,pin,model),measured);
  assert.deepEqual(measured.map(r=>readFileSync(join(output,r.name),'utf8')),contents);
});
