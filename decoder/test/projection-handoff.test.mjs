import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identity,capabilityGuest} from '../src/prism/intent.mjs';
import planeSources from '../prism/planes-runtime.json' with {type:'json'};
const runtime=identity(planeSources);
import {rowImplementation} from '../src/prism/rows.mjs';
import {encodedArithmetic} from '../src/prism/transition.mjs';
import before from '../prism/equations-trunk.json' with {type:'json'};
import after from '../prism/planes-trunk.json' with {type:'json'};
import profile from '../prism/coverage-profile.json' with {type:'json'};
import trial from '../prism/projection-handoff.json' with {type:'json'};
import cold from '../prism/frontier.json' with {type:'json'};
import text from '../prism/frontier-text.json' with {type:'json'};

const {binding,capacity,scope,first,second,retired,admissions,events,attributes}=trial;
const [prefix,restore,suffix,continuation]=events;

test('two independently admitted execution providers share a single verified projection coordinate',()=>{
  assert.equal(runtime,trial.runtime);
  assert.equal(binding,profile.binding);
  assert.equal(scope,cold.scope);
  assert.equal(trial.module,before.wasm);
  assert.equal(trial.module,after.wasm);
  assert.notEqual(before.activation,after.activation);
  const keys=[...profile.keys,identity({relation:'binding',subject:binding})].sort();
  const subject=identity({capabilities:capabilityGuest.modelKappa,bindings:[binding],requirements:keys});
  const projection=identity({scope,verified:false,subject,profile:encodedArithmetic,program:trial.module});
  assert.equal(admissions.length,2);
  for(const [i,proof] of [before,after].entries()){
    const host=[first,second][i];
    assert.equal(host.proof,identity(proof));
    const provider=identity({runtime,arithmetic:encodedArithmetic,wasm:trial.module,
      rowImplementation,activation:proof.activation});
    const grants=keys.map(requirement=>[requirement,identity({scope:'comparison',provider,requirement,
      grants:[[binding,identity(proof)]]})]);
    const authority=identity({subject,provider,grants});
    assert.equal(host.provider,provider);
    assert.equal(host.authority,authority);
    assert.deepEqual(admissions[i],{scope,verified:false,subject,projection,provider,authority,capacity});
    assert.equal(host.held.coordinate,projection);
    assert.equal(host.held.opens,i+1);
    assert.equal(host.held.occupied,false);
    assert.equal(host.released,0);
    assert.ok(host.held.live>=host.held.resident&&host.held.live<=capacity);
    const span=attributes.find(a=>a['prism.projection.authority']===authority);
    assert.equal(span['prism.projection.address'],projection);
    assert.equal(span['prism.projection.live'],host.held.live);
  }
  assert.equal(retired.coordinate,projection);
  assert.equal(retired.live+retired.resident,0);
});

test('resumed Qwen consumes resident bytes directly and matches an independent cold continuation',()=>{
  assert.deepEqual(events.map(e=>e.kind),['prefix','restore','suffix','continuation']);
  assert.equal(prefix.resident,first.held.resident);
  assert.equal(restore.resident,prefix.resident);
  assert.equal(restore.stateBytes,first.write.writtenBytes);
  assert.equal(restore.products+restore.reads+restore.transportBytes+restore.hits,0);
  assert.deepEqual(trial.pin,cold.replay.pin);
  assert.equal(restore.key,prefix.key);
  assert.equal(second.provider,cold.restored.provider);
  assert.deepEqual([suffix.token,continuation.token],text.tokens);
  for(const [i,event] of [prefix,suffix,continuation].entries()){
    const expected=cold.replay.events[i];
    for(const field of ['key','scores','words','position','token','products'])
      assert.equal(event[field],expected[field]);
    assert.equal(event.stagedBytes+event.hits,0);
    assert.equal(event.bytes+event.authenticationBytes,event.transportBytes);
    assert.ok(event.directBytes>0&&event.avoidedBytes>0);
    assert.ok(event.resident<=event.live&&event.live<=event.limit);
  }
  for(const event of events){
    const span=attributes.find(a=>a['prism.projection.kind']===event.kind);
    for(const [field,value] of Object.entries(event))assert.equal(span['prism.projection.'+field],value);
  }
  const [,fresh,next]=cold.restored.events;
  assert.ok(suffix.transportBytes+continuation.transportBytes<fresh.checkpoint+next.checkpoint);
  assert.equal(suffix.transportBytes,cold.replay.events[1].checkpoint);
  assert.equal(suffix.products,fresh.products);
  assert.equal(continuation.products,next.products);
});
