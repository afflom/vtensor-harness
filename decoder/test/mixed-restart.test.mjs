import {test} from 'node:test';
import assert from 'node:assert/strict';
// These observations were collected by the preceding executable.
import rowRuntime from '../prism/row-runtime.json' with {type:'json'};
const runtime=identity(rowRuntime);
import {rowImplementation} from '../src/prism/rows.mjs';
import {identity} from '../src/prism/intent.mjs';
import current from '../prism/semantic-trunk.json' with {type:'json'};
import older from '../prism/transport-control.json' with {type:'json'};
import restart from '../prism/semantic-restart.json' with {type:'json'};
import mixed from '../prism/mixed-restart.json' with {type:'json'};

test('a successor crosses both executable changes in both directions without prefix evaluation',()=>{
  assert.equal(mixed.comparison,identity(older));
  assert.equal(mixed.scope,identity({purpose:'public continuation trial',binding:current.binding,prompt:current.tokens}));
  assert.notEqual(mixed.scope,restart.scope);
  assert.notEqual(current.activation,older.activation);
  assert.notEqual(current.wasm,older.wasm);
  const changes=new Set();
  const runs=[mixed.before,...mixed.resumes],same=[restart.before,...restart.resumes];
  assert.equal(runs.length,same.length);
  assert.deepEqual(runs.flatMap(s=>s.steps),current.steps.map(({logprob,...step})=>step));
  for(const [i,run] of runs.entries()){
    const profile=run.runtime===runtime?current:older;
    assert.equal(run.artifact,profile.activation);
    if(profile===current)assert.equal(run.rowImplementation,rowImplementation);
    else assert.notEqual(run.rowImplementation,rowImplementation);
    assert.equal(run.projection,profile.wasm);
    assert.deepEqual(run.steps,same[i].steps);
    assert.equal(run.products,same[i].products);
    if(!i)continue;
    const previous=runs[i-1];
    if(previous.runtime!==run.runtime)changes.add(run.runtime);
    assert.equal(run.restored.products,0);
    assert.equal(run.restored.reads,0);
    assert.equal(run.confirmed.address,previous.retained.address);
    assert.equal(run.restored.equivalent,previous.retained.equivalent);
    assert.equal(run.restored.equivalent,same[i].restored.equivalent);
    assert.equal(run.steps[0].predecessor,previous.steps.at(-1).successor);
  }
  assert.ok(changes.has(runtime)&&changes.has(mixed.before.runtime));
  assert.notEqual(runtime,mixed.before.runtime);
});
