import test from 'node:test';
import assert from 'node:assert/strict';
import {evidence,verifyEvidence,replay} from '../tools/volume/verify.mjs';
const dir='prism/volume';
test('the sealed image experiment reproduces the production worker and evidence',()=>{
  assert.match(replay(dir),/^blake3:/);
});
test('altered placement, operand demand, predictions and settlement cannot satisfy the evidence',()=>{
  for(const alter of [
    x=>x.pin.volume.bytes--,x=>x.pin.relation='unknown',x=>x.mounts.stream.views.reverse(),
    x=>x.lifecycle.runs.prefill.pins.routeMacs++,x=>x.lifecycle.runs.repeat.operands='unbound',
    x=>x.lifecycle.runs.extend.scores.pop(),x=>x.chat.text+='!',x=>x.withdraw.aborted=false,
    x=>x.damage.rejected='timeout'
  ]){
    const sample=evidence(dir);
    alter(sample);
    assert.throws(()=>verifyEvidence(sample));
  }
});
