import test from 'node:test';
import assert from 'node:assert/strict';
import {coordinate} from '../prism/obligations/pitch.mjs';
import {viewDomain,leafDomain} from '../src/prism/physical-view.mjs';
const locate=Function('return '+coordinate())();
const {accepts,leaf}=leafDomain(locate);

test('mount and regrouping create no physical slices, only a selected leaf is read',async()=>{
  const domain=viewDomain(locate);
  const image=new Blob(['.ab--cd--ef.']);
  const header=new Blob(['hi']);
  const reads=[];
  const slice=Blob.prototype.slice;
  Blob.prototype.slice=function(start,end){
    reads.push([start,end]);
    return slice.call(this,start,end);
  };
  try{
    const a=domain.source(image,[[1,3],[5,7]],header,0,2);
    const b=domain.source(image,[[9,11]],header,2,0);
    const joined=domain.join([new Uint8Array([88]),a.slice(2),b],'logical');
    assert.equal(joined.size,7);
    assert.deepEqual(reads,[]);
    const grant=domain.grant(joined,1,7,2);
    assert.deepEqual(reads,[[1,11]]);
    assert.equal(grant.size,6);
    assert.equal(grant.pitch,4);
    assert.equal(await leaf(structuredClone(grant),2,2).text(),'cd');
    assert.deepEqual(reads,[[1,11],[4,6]]);
    assert.equal(await domain.read(a,0,a.size).text(),'hiabcd');
    assert.equal(await domain.read(joined,0,joined.size).text(),'Xabcdef');
  }finally{Blob.prototype.slice=slice;}
});

test('all and only ordered affine leaf placements within a small arena admit',async()=>{
  const bytes='abcdefg',image=new Blob([bytes]),domain=viewDomain(locate);
  for(const width of [1,2])for(let a=0;a<=bytes.length-width;a++)
    for(let b=0;b<=bytes.length-width;b++)for(let c=0;c<=bytes.length-width;c++){
      const indices=[a,b,c],ranges=indices.map(i=>[i,i+width]);
      const file=domain.source(image,ranges,image,0,0);
      const open=()=>domain.grant(file,0,file.size,width);
      if(b-a!==c-b||b-a<width){assert.throws(open);continue;}
      const grant=open();
      assert(accepts(grant,width));
      for(const [ordinal,index] of indices.entries())
        assert.equal(await leaf(grant,ordinal*width,width).text(),bytes.slice(index,index+width));
    }
});

test('ownership, span geometry and clone boundaries are checked before acquisition',()=>{
  const image=new Blob(['abcdefghijk']),domain=viewDomain(locate);
  const file=domain.source(image,[[0,2],[3,5],[6,8]],image,0,0);
  assert(!viewDomain(locate).owns(file));
  assert.throws(()=>viewDomain(locate).grant(file,0,6,2));
  assert.throws(()=>domain.grant(file,0,7,2));
  assert.throws(()=>domain.grant(file,0,6,3));
  assert.throws(()=>domain.grant(domain.join([file,new Uint8Array(2)]),0,8,2));
  const grant=domain.grant(file,0,6,2);
  for(const x of [{size:4},{data:image},{data:image.slice(0,7)},{pitch:1},{pitch:0},
    {width:1},{pitch:Infinity},{size:Number.MAX_SAFE_INTEGER},{pitch:Number.MAX_SAFE_INTEGER}]){
    assert.throws(()=>leaf({...grant,...x},0,2));
  }
  for(const offset of [-1,0.5,1,5,6,NaN,Infinity,Number.MAX_SAFE_INTEGER])assert.throws(()=>leaf(grant,offset,2));
  assert.throws(()=>leaf(grant,0,0));
  assert.throws(()=>leaf(grant,0,1));
});

test('a merged interval remains contiguous and grants cannot extend to surrounding data',async()=>{
  const domain=viewDomain(locate);
  const image=new Blob(['.abcdef!']);
  const file=domain.source(image,[[0,8]],image,0,0);
  const grant=domain.grant(file,1,7,2);
  assert.equal(grant.data.size,6);
  assert.equal(await leaf(grant,4,2).text(),'ef');
  assert.equal(await leaf(domain.grant(file,1,3,2),0,2).text(),'ab');
  assert.throws(()=>domain.grant(file,1,1,1));
});
