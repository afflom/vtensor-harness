import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {identity} from '../src/prism/intent.mjs';
import {bindFolder} from '../src/prism/whole-source.mjs';
import {whole} from '../prism/obligations/whole.mjs';
import {inspect} from '../tools/whole/verify-source.mjs';
import {compile} from '../tools/whole/site.mjs';
import {product} from '../src/prism/qwen.mjs';

function modelOf(items){
  const shards=items.map(([name,data])=>({url:'https://example.org/'+name,kappa:identity(data),
    bytes:Buffer.byteLength(data),sha256:createHash('sha256').update(data).digest('hex')}));
  const fields=shards.map(({bytes,kappa})=>({bytes,kappa}));
  return {shards,root:identity(fields),url:shards[0].url,size:fields.reduce((n,v)=>n+v.bytes,0)};
}
const data=[['b','one'],['a','second']];
const source=modelOf(data);
const file=(name,s,top='choice')=>Object.assign(new Blob([s]),{webkitRelativePath:top+'/'+name});
const files=data.map(([n,s])=>file(n,s));
const pin={root:source.root,headerBytes:5,catalogBytes:7};
function binder(model=source,volume=()=>assert.fail('Unexpected image admission')){
  const {program,...layout}=whole(model);
  return bindFolder(layout,Function('return '+program)(),volume);
}

test('complete source order comes from the admitted graph, retaining immutable owners',async()=>{
  const open=binder();
  const result=await open(source,[...files.toReversed(),file('ignored','x')],pin);
  assert.equal(result.metadataBytes,0);
  assert.deepEqual(result.source.files.map(f=>f.metadata.originalURL),source.shards.map(s=>s.url));
  const first=await result.source.open();
  first.forEach((f,i)=>assert.equal(f,files[i]));
  first.reverse();
  assert.equal((await result.source.open())[0],files[0]);
  const newOwner=file(...data[0]);
  const next=await open(source,[newOwner,files[1]],pin);
  assert.equal((await next.source.open())[0],newOwner);
  const repeated=modelOf([...data,data[0]]);
  const repeatedView=await (await binder(repeated)(repeated,files,{root:repeated.root})).source.open();
  assert.equal(repeatedView[0],repeatedView.at(-1));
});

test('representation conflict, stale binding, cancellation and incomplete sources refuse admission',async()=>{
  const open=binder();
  for(const demand of [[],files.slice(1),[...files,files[0]],[...files,file('prism.img','')],
    [file('b','bad-size'),files[1]],[file('b','one','other'),files[1]],[...files,file('../x','x')]])
    await assert.rejects(open(source,demand,pin));
  await assert.rejects(open(source,files,{root:identity('other')}));
  await assert.rejects(open({...source,shards:source.shards.toReversed()},files,pin));
  await assert.rejects(open(source,files,pin,AbortSignal.abort()),{name:'AbortError'});
  assert.throws(()=>whole({...source,root:'other'}));
  assert.throws(()=>whole(modelOf([data[0],['b','other']])),/Ambiguous/);
  assert.equal(compile().layout.root,product.root);
});

test('image admission belongs to its original verifier and cannot silently switch owners',async()=>{
  const image=file('prism.img','image');
  const open=binder(source,async(m,items,p)=>{
    assert.equal(m,source);assert.equal(items[0],image);assert.equal(p,pin);
    return m;
  });
  assert.deepEqual(await open(source,[image],pin),{source,metadataBytes:12});
  await assert.rejects(binder(source,async()=>{throw Error('bad proof');})(source,[image],pin),/bad proof/);
});

test('names and sizes confer no verification evidence on same-length replacements',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'source-grant-'));
  try{
    for(const [name,text] of data)writeFileSync(join(dir,name),text);
    const result=await inspect(dir,source);
    assert.equal(result.root,source.root);
    writeFileSync(join(dir,'b'),'bad');
    await assert.rejects(inspect(dir,source),/digest mismatch/);
  }finally{rmSync(dir,{recursive:true});}
});
