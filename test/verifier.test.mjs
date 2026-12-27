import test from 'node:test';
import assert from 'node:assert/strict';
import {payloadReady,payloadKappa,createVerifier} from '../src/prism/payload.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import artifact from '../prism/verifier.json' with {type:'json'};
import catalog from '../prism/experts.json' with {type:'json'};
import model from '../prism/harness-model.json' with {type:'json'};

test('SIMD verification handles every catalog stride without merging stream lifetimes',async()=>{
  await payloadReady;
  assert.equal(model.facets.desiredState.execution.verifier.source,artifact.source);
  const widths=new Set(catalog.shards.flatMap(shard=>shard.entries.map(e=>e.stride)));
  const [a,b]=await Promise.all([createVerifier(),createVerifier()]);
  for(const width of widths) {
    const bytes=Uint8Array.from({length:width},(_,i)=>i%251);
    const expected=kappa(bytes);
    a.begin();
    b.begin();
    a.update(bytes.subarray(0,artifact.stripe-1));
    b.update(bytes.subarray(0,artifact.width+1));
    assert.equal(payloadKappa(bytes),expected);
    a.update(bytes.subarray(artifact.stripe-1));
    b.update(bytes.subarray(artifact.width+1));
    assert.equal(a.finish(),expected);
    assert.equal(b.finish(),expected);
    bytes[bytes.length-1]^=1;
    assert.notEqual(payloadKappa(bytes),expected);
  }
});
