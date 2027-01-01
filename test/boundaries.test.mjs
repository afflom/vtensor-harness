import test from 'node:test';
import assert from 'node:assert/strict';
import {extent} from '../tools/boundaries/site.mjs';
import {validate,verify} from '../tools/boundaries/verify.mjs';
import observations from '../prism/boundaries/observations.json' with {type:'json'};

test('short reads stop at complete neighbors and never cross a typed leaf',()=>{
  const spans=[{start:5,end:9},{start:9,end:12},{start:12,end:14,leaf:'expert'},{start:14,end:18}];
  for(let start=0;start<18;start++){
    for(let size=1;size<=18;size++){
      if(start>=12&&start<14){
        assert.throws(()=>extent(spans,start,18,size),/Untyped/);
        continue;
      }
      const {lower,upper}=extent(spans,start,18,size);
      assert(lower<=start&&start<upper);
      const end=start<5?5:start<9&&start+size<12?9:start<12?12:18;
      assert.equal(upper,end);
    }
  }
  assert.deepEqual(extent([],2,8,4),{lower:0,upper:8});
});
test('the loader preserves all request coordinates, scores and release authority',async()=>{
  const broken=structuredClone(observations);
  broken[0].next.frames--;
  assert.throws(()=>validate(broken));
  assert(await verify('prism/boundaries',true));
});
