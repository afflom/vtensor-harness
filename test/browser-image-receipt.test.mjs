import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,replay} from '../tools/image/verify.mjs';
import chat from '../prism/image/chat.json' with {type:'json'};

test('the sealed chat connects full checkpoint reconstruction to visible offline delivery',()=>{
  assert.match(replay('prism/image'),/^blake3:/);
});
test('network acquisition, duplicate storage, missing shards and incomplete output fail the contract',()=>{
  for(const alter of [
    x=>x.certificate.sources.pop(),x=>x.certificate.sources.reverse(),
    x=>x.certificate.sources[0].sha256='other',x=>x.certificate.catalog='other',
    x=>x.external++,x=>x.modelRequests++,x=>x.storage.otherEntries++,x=>x.storage.scratch.push(-1),x=>x.cacheEntries++,
    x=>x.activationMs=0,x=>x.signatureMs=x.completionMs+1,x=>x.visible='lambda x:'
  ]){
    const sample=structuredClone(chat);
    alter(sample);
    assert.throws(()=>plan(sample));
  }
});
