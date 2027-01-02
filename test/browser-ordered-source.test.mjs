import test from 'node:test';
import assert from 'node:assert/strict';
import {ordered} from '../prism/obligations/ordered.mjs';
import {selectPlacement} from '../src/prism/ordered-source.mjs';
import {lower} from '../tools/ordered/lower.mjs';
import {readFileSync} from 'node:fs';

function file(name,text='x',root='grant'){
  const blob=new File([text],name);
  Object.defineProperty(blob,'webkitRelativePath',{value:root+'/'+name});
  return blob;
}
function fixture(parts){
  const shards=parts.map((body,i)=>({bytes:body.length,url:'https://example.org/'+i,sha256:'digest-'+i}));
  const model={root:'fixture',size:parts.join('').length,shards};
  const files=parts.map((body,i)=>file(String(i),body));
  return {model,plan:ordered(model),files};
}
test('the complete domain of each immutable source is borrowed once, regardless of chooser order',async()=>{
  for(const parts of [['a'],['ab','cdef'],['A','B','C','D','E']]){
    const {model,plan,files}=fixture(parts);
    const grant=selectPlacement(plan,model,[...files.toReversed(),file('unrelated')]);
    assert.equal(grant.image,false);
    for(const [i,blob] of grant.blobs.entries())assert.equal(blob,files[i]);
    assert.deepEqual(await Promise.all(grant.blobs.map(b=>b.text())),parts);
    const next=parts.map((_,i)=>file(String(i),'?'.repeat(parts[i].length)));
    const other=selectPlacement(plan,model,next);
    for(const [i,blob] of other.blobs.entries())assert.equal(blob,next[i]);
    assert(!('verified' in other));
  }
});
test('no partial grant, ambiguous physical ownership, or substitution on failure',()=>{
  const {model,plan,files}=fixture(['ab','c']);
  const image=file('prism.img');
  const select=list=>selectPlacement(plan,model,list);
  assert.deepEqual(select([image]),{image:true});
  for(const list of [[],files.slice(1),[...files,files[0]],[...files,image],
    [...files,file('site/catalog.json')],[file('0','a'),files[1]],
    [files[0],file('1','b','other')],[file('nested/0','ab'),files[1]]])
    assert.throws(()=>select(list));
  const cancelled=AbortSignal.abort();
  assert.throws(()=>selectPlacement(plan,model,files,cancelled),{name:'AbortError'});
  assert.throws(()=>selectPlacement(plan,{...model,root:'changed'},files));
  assert.throws(()=>selectPlacement(plan,{...model,shards:model.shards.toReversed()},files));
  const [a,b]=model.shards;
  for(const shards of [[a,a],[{...a,bytes:0}],[{...b,url:'https://example.org/prism.img'}],
    [{...a,bytes:Number.MAX_SAFE_INTEGER},b]])assert.throws(()=>ordered({...model,shards}));
});
test('the released snapshot ABI can publish borrowed files only through the same immutable source contract',async()=>{
  const {adapter,binding:{plan}}=lower();
  const image=readFileSync('src/prism/image-source.mjs','utf8');
  assert(adapter.endsWith(image.slice(image.indexOf('  const files=model.shards.map('))));
  assert.deepEqual(plan,JSON.parse(readFileSync('prism/ordered/binding.json')).plan);
});
