import assert from 'node:assert/strict';
import test from 'node:test';
import {evidence} from '../tools/occupied/evidence.mjs';
import {summarize} from '../tools/occupied/meter.mjs';
import {read} from '../tools/incidence/compile.mjs';

test('charged reduction support reconciles products and actual visits separately from clocks',async()=>{
  const dir='prism/occupied',layout=read(dir,'program').layout;
  for(const task of ['prefill','stream']){
    const {support:s}=read(dir,'observed-'+task);
    const result=summarize(s,layout);
    assert.equal(result.originalMergeTerms,result.retainedMergeTerms+result.avoidedMergeTerms);
    assert.equal(result.nonzeroCells+result.zeroTermsInActiveGroups,result.retainedMergeTerms);
    assert.throws(()=>summarize({...s,activeGroups:s.groups+1},layout));
    assert.throws(()=>summarize({...s,nonzeroCells:s.activeGroups*layout.ratio+1},layout));
    assert.throws(()=>summarize({...s,cellProducts:0},layout));
  }
  assert.equal(await evidence(dir),read(dir,'exposure').checkpoint.checkpointKappa);
});
