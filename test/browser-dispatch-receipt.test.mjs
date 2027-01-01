import test from 'node:test';
import assert from 'node:assert/strict';
import {compare,difference,history,costs} from '../tools/dispatch/observe.mjs';
import {verify} from '../tools/dispatch/verify.mjs';
import diagnostic from '../prism/dispatch/diagnostic.json' with {type:'json'};
import generation from '../prism/dispatch/generation.json' with {type:'json'};
import prefill from '../prism/dispatch/prefill.json' with {type:'json'};
import selection from '../prism/dispatch/selection.json' with {type:'json'};

test('the worker and dispatcher conserve the same projection, column and reader obligations',()=>{
  const windows=history(diagnostic);
  const {cold,repeat}=diagnostic.runs;
  assert.equal(windows.repeat.tiles,0);
  assert(windows.prefill.columns>windows.prefill.experts);
  assert.throws(()=>difference(repeat));
  for(const field of ['observed','columns','experts']){
    const dispatch={...cold.dispatch,[field]:cold.dispatch[field]+1};
    assert.throws(()=>difference({...cold,dispatch}));
  }
  assert.throws(()=>difference({...cold,elapsedMs:0}));
  // Changing nested service time cannot make the owner clock longer.
  assert.deepEqual(difference({...cold,hashMicros:cold.hashMicros*2}),windows.cold);
});

test('the admission decision covers both orderings and rejects missing or changed outcomes',()=>{
  const prices=compare({generation,prefill});
  assert.deepEqual({...prices,costs:costs({generation,prefill},prices)},selection);
  for(const {candidate,control} of Object.values(selection.costs)){
    assert.equal(candidate.macs,control.macs);
    for(const record of [candidate,control])assert.equal(record.firstBytes+record.repeatedBytes+record.otherBytes,record.readerBytes);
  }
  assert.throws(()=>compare({generation: [...generation].reverse(),prefill}));
  assert.throws(()=>compare({generation,prefill:prefill.slice(1)}));
  const drift=structuredClone(prefill);
  drift.at(-1).scores=[];
  assert.throws(()=>compare({generation,prefill:drift}));
});

test('the browser release matches the measured image selected by the Console-bound graph',async()=>{
  assert(await verify('prism/dispatch',true));
});
