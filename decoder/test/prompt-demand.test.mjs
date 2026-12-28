import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import comparison from '../prism/prompt-runtime.json' with {type:'json'};
import before from '../prism/projection-control.json' with {type:'json'};
const after=rowRuntime;
// These observations were collected by the preceding executable.
import rowRuntime from '../prism/row-runtime.json' with {type:'json'};
const runtime=identity(rowRuntime);
import record from '../prism/row-prompt.json' with {type:'json'};
import control from '../prism/semantic-trunk.json' with {type:'json'};

test('prompt demand retains every requested score, selection and successor in both execution orders',()=>{
  assert.equal(record.runtime,runtime);
  assert.equal(record.reference,kappa(readFileSync('tools/prompt-reference.cpp')));
  for(const k of ['wasm','activation','binding'])assert.equal(record[k],control[k]);
  assert.ok(record.admissionMs>0&&record.capacity>0);
  assert.ok(record.prompt.length>1);
  assert.notDeepEqual(record.prompt,control.tokens);
  assert.deepEqual(record.samples.map(s=>s.prefix),[false,true,true,false]);
  const first=record.samples[0].boundaries;
  assert.deepEqual(first.map(item=>item.name),['prompt','continuation']);
  assert.equal(record.attributes.length,record.samples.length*first.length);
  const spans=[...record.attributes];
  for(const {prefix,observed,boundaries} of record.samples){
    assert.equal(observed,prefix?first.length:record.prompt.length+1);
    assert.equal(boundaries.length,first.length);
    for(const [i,b] of boundaries.entries()){
      for(const k of ['name','position','successor','scores','token','words'])assert.equal(b[k],first[i][k]);
      assert.equal(b.position,record.prompt.length-1+i);
      assert.equal(b.words,control.comparisons[i].logits);
      assert.equal(b.hits,0);
      assert.ok(b.peak<=record.capacity&&b.micros>0&&b.products>0);
      if(prefix&&!i){
        assert.equal(b.prefixPositions,record.prompt.length-1);
        assert.ok(b.undemanded>0&&b.products<first[i].products);
        assert.ok(b.bytes+b.avoidedBytes<first[i].bytes+first[i].avoidedBytes);
      }else{
        assert.equal(b.undemanded+b.prefixPositions,0);
        assert.equal(b.products,first[i].products);
      }
      assert.ok(b.mapping.extensions>=b.mapping.planned&&b.mapping.expanded>=0);
      const index=spans.findIndex(a=>a['prism.mapping.extensions']===b.mapping.extensions&&
        a['prism.mapping.planned']===b.mapping.planned&&a['prism.mapping.expanded']===b.mapping.expanded&&
        a['prism.decoder.successor']===b.successor&&
        a['prism.decoder.micros']===b.micros&&a['prism.decoder.products']===b.products&&
        a['prism.decoder.undemanded']===b.undemanded&&a['prism.decoder.positions']===b.prefixPositions&&
        a['prism.decoder.transport_bytes']===b.bytes&&a['prism.binding']===record.binding);
      assert.ok(index>=0);
      spans.splice(index,1);
    }
  }
  assert.equal(spans.length,0);
});
test('unobserved prior and current executors return the same causal answer with fresh guests',()=>{
  assert.equal(comparison.comparison,identity(record));
  const {samples,capacity,attributes}=comparison;
  const prior=samples[1].runtime;
  assert.equal(prior,identity(before));
  assert.notEqual(prior,runtime);
  const changed=[...new Set([...Object.keys(before),...Object.keys(after)])]
    .filter(path=>before[path]!==after[path]).sort();
  assert.deepEqual(changed,['src/prism/projection-mapping.mjs','src/prism/transition.mjs']);
  assert.deepEqual(samples.map(s=>s.runtime),[runtime,prior,prior,runtime]);
  const spans=[...attributes];
  const control=record.samples.find(r=>r.prefix).boundaries;
  for(const s of samples){
    assert.equal(s.measured.length,control.length);
    for(const [i,m] of s.measured.entries()){
      const b=control[i];
      for(const k of ['name','products','activations','hits','token','successor'])assert.equal(m[k],b[k]);
      assert.equal(m.bytes+m.avoidedBytes,b.bytes+b.avoidedBytes);
      assert.ok(m.micros>0&&m.poolPeakBytes<=capacity);
      assert.ok(m.gc.events>=m.gc.major&&m.gc.micros>=0);
      assert.ok(m.extensions>=0&&m.expanded>=0);
      const index=spans.findIndex(a=>a['prism.decoder.runtime']===s.runtime&&
        a['prism.decoder.successor']===m.successor&&a['prism.decoder.micros']===m.micros&&
        a['prism.decoder.products']===m.products&&a['prism.decoder.transport_bytes']===m.bytes&&
        a['prism.mapping.extensions']===m.extensions&&a['prism.mapping.expanded']===m.expanded&&
        a['prism.gc.events']===m.gc.events&&a['prism.gc.major']===m.gc.major&&a['prism.gc.micros']===m.gc.micros);
      assert.ok(index>=0);
      spans.splice(index,1);
    }
  }
  // Prove the improvement in both orders at equivalent demand. Timing
  // and collection pauses are observations and vary with the host.
  for(const [a,b] of [[0,1],[3,2]])for(const i of control.keys()){
    const current=samples[a].measured[i],earlier=samples[b].measured[i];
    for(const key of ['bytes','expanded','poolPeakBytes'])assert.equal(current[key],earlier[key]);
    assert.ok(current.extensions<earlier.extensions);
  }
  assert.equal(spans.length,0);
});
