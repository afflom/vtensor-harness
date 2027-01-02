import test from 'node:test';
import assert from 'node:assert/strict';
import {charge} from '../tools/radix-support/meter.mjs';
import {layout} from '../tools/occupied/lower.mjs';
import reference from '../prism/occupied/demand.json' with {type:'json'};

test('visits include cancelled coordinates and exclude unwritten cells without changing product count',()=>{
  for(const base of Object.values(reference)){
    const {directProducts,cellProducts,nonzeroCells:nonzero,originalMergeTerms:total}=base;
    const sample={directProducts,cellProducts,nonzero,chunks:total/layout.cells,visited:nonzero+1};
    const c=charge(sample,base,layout);
    assert.equal(c.visitedZeros,1);
    assert.equal(c.omitted,total-nonzero-1);
    assert.equal(charge({...sample,visited:total},base,layout).omitted,0);
    for(const patch of [{nonzero:0},{chunks:0},{visited:nonzero-1},{visited:total+1},
      {cellProducts:0},{directProducts:0},{visited:Infinity},{other:0}]){
      assert.throws(()=>charge({...sample,...patch},base,layout));
    }
  }
});
