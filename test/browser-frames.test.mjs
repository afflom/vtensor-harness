import test from 'node:test';
import assert from 'node:assert/strict';
import {observations} from '../tools/trace-placement.mjs';
import comparison from '../prism/browser-resident.json' with {type:'json'};
import diagnostic from '../prism/browser-frames.json' with {type:'json'};

test('an interrupted browser trace distinguishes frame delivery from settlement',()=>{
  const {application,request,samples,settlement}=diagnostic;
  assert.equal(application,comparison.applications.indexed);
  assert.equal(settlement,undefined);
  assert.notDeepEqual(request.messages,comparison.requests[0].messages);
  assert.equal(request.cache_prompt,false);
  assert.ok(samples.every(s=>s.finish===null));
  assert.ok(samples.at(-1).length>0);
  for(const [i,s] of samples.entries()) for(const key of ['ms','bytes','planMicros','length']){
    assert.ok(Number.isSafeInteger(s[key]) && s[key]>=(samples[i-1]?.[key]??0));
  }
  const log='2026-12-27T22:34:54.195Z qtest frame null 5 0 6407954432 115844';
  // Truncated or reordered frame logs cannot be misread as valid advances.
  assert.equal(observations(log)[0].length,5);
  assert.throws(()=>observations(log+'\n'+log),/Expected/);
});
