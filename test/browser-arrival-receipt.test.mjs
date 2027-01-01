import test from 'node:test';
import assert from 'node:assert/strict';
import {verify} from '../tools/arrival/verify.mjs';
import {audit,evaluate,timeline} from '../tools/arrival/observe.mjs';
import sample from '../prism/arrival/lifecycle.json' with {type:'json'};
import generationA from '../prism/arrival/generation.json' with {type:'json'};
import prefillA from '../prism/arrival/prefill.json' with {type:'json'};
import generationB from '../prism/arrival/mirror-generation.json' with {type:'json'};
import prefillB from '../prism/arrival/mirror-prefill.json' with {type:'json'};
const generation=generationA.concat(generationB),prefill=prefillA.concat(prefillB);

test('issued proof accounting, full clocks and distinct arithmetic work are independently checked',()=>{
  for(const key of ['residualJobs','delegatedJobs','firstJobs','preparedEdges']){
    const {pins,elapsedMs}=prefill[0];
    assert.throws(()=>audit({...pins,[key]:pins[key]+1},elapsedMs));
  }
  for(const key of ['preparedMicros','settleMicros']){
    const {pins,elapsedMs}=prefill[0];
    assert.throws(()=>audit({...pins,[key]:Math.ceil(elapsedMs*1000)+pins.transportWaitMicros},elapsedMs));
  }
  for(const key of ['routeMacs','routeCoefficients','transportColumns']){
    const changed=structuredClone(prefill);
    changed[0].pins[key]++;
    assert.throws(()=>evaluate(sample,generation,changed));
  }
  const order=structuredClone(generation);
  evaluate(sample,generation,prefill);
  [order[0],order[1]]=[order[1],order[0]];
  assert.throws(()=>evaluate(sample,order,prefill));
});
test('the measured request partition never adds overlapping hash and placement clocks',()=>{
  for(const row of [...generation,...prefill]){
    if(row.worker.workerSha256!==sample.worker.workerSha256)continue;
    const windows=timeline(row);
    const segments=Object.values(windows);
    assert(segments.every(n=>Number.isSafeInteger(n)&&n>=0));
    assert.equal(segments.reduce((a,b)=>a+b),Math.round(row.elapsedMs*1000));
    assert.deepEqual(timeline({...row,hashMicros:row.hashMicros*2,
      pins:{...row.pins,operandPlaceMicros:row.pins.operandPlaceMicros*2}}),windows);
  }
  assert.throws(()=>evaluate(sample,generationA,prefillA));
});

test('the browser selection binds both complete experiments and the generated worker',async()=>{
  assert(await verify('prism/arrival',true));
});
