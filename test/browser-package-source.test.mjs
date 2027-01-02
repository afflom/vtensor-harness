import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {packageSource} from '../src/prism/package-source.mjs';
import {link} from '../prism/obligations/volume.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
function input(path,value){
  const blob=new File([value],path.split('/').at(-1));
  return Object.defineProperty(blob,'webkitRelativePath',{value:path});
}
function fixture(){
  const parts=['Alpha','Beta'];
  const model={root:'fixture',url:'urn:operand',size:parts.join('').length,
    shards:parts.map((part,i)=>({sha256:digest(part),bytes:part.length,url:'urn:shard:'+i}))};
  const volume={root:model.root,start:0,bytes:7,size:7};
  const plan=link(model,volume,{sources:model.shards.map(s=>s.sha256),
    regions:[[0,1,1,3],[3,0,1,4]]});
  const catalog=JSON.stringify({...plan,headers:digest('AB')});
  const pin={root:model.root,volume,relation:plan.relation,headerBytes:plan.headerBytes,
    catalog:digest(catalog),catalogBytes:catalog.length};
  const files=[input('folder/site/headers.bin','AB'),input('folder/prism.img','etalpha'),
    input('folder/site/catalog.json',catalog)];
  return {model,files,pin,parts};
}
test('one folder supplies only the exact placement inputs and preserves logical source order',async()=>{
  const {model,files,pin,parts}=fixture();
  for(const blob of [files[1],input('folder/site/script.js','unused')]){
    blob.arrayBuffer=()=>assert.fail('unexpected whole input read');
    if(blob!==files[1])files.push(blob);
  }
  const source=await packageSource(model,files.reverse(),pin);
  assert.deepEqual(await Promise.all((await source.open()).map(b=>b.text())),parts);
  assert.deepEqual(source.files.map(f=>f.metadata.originalURL),model.shards.map(s=>s.url));
});
test('mixed or incomplete grants, wrong metadata, cancellation and duplicate inputs cannot publish',async()=>{
  const {model,files,pin}=fixture();
  const open=(selection,signal)=>packageSource(model,selection,pin,signal);
  for(const f of files){
    await assert.rejects(open(files.filter(x=>x!==f)),/containing/);
    await assert.rejects(open([...files,f]),/Duplicate/);
  }
  await assert.rejects(open([...files,input('other/file','')]),/one Prism/);
  await assert.rejects(open([input('folder/site/headers.bin','BA'),...files.slice(1)]),/metadata/);
  await assert.rejects(open(files,AbortSignal.abort()),{name:'AbortError'});
  const abort=new AbortController();
  const buffer=files[2].arrayBuffer.bind(files[2]);
  files[2].arrayBuffer=()=>{abort.abort();return buffer();};
  await assert.rejects(open(files,abort.signal),{name:'AbortError'});
});
