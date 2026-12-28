// Same trunk, checkpoint, observations and autonomous continuation.
// This comparison isolates the encoded CPU contract from ordered f32.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {compareTrunk} from './trunk-trial.mjs';
import {encodedProvider} from './encoded-provider.mjs';
import ordered from '../prism/trunk-comparison.json' with {type:'json'};

const [build,dir,lib]=process.argv.slice(2);
const source=path=>kappa(readFileSync(path));
const receipt=await compareTrunk(build,dir,join(dir,'profile'),'encoded',()=>{
  const capacity=process.availableMemory();
  const {rows,semantics,contraction,counts,codecs}=encodedProvider(join(dir,'encoded.node'),lib,capacity);
  return {provider:rows,capacity,proof(base){
    assert.equal(base,ordered.reference);
    assert.ok(counts.encodings>0&&counts.rowProducts>0);
    assert.equal(rows.stats().stagedBytes,0);
    const reference=identity({base,adapter:source('tools/dot-profile.hpp'),patch:source('tools/dot-profile.patch')});
    const {activations,activationHits,activationBytesAvoided}=rows.stats();
    assert.equal(activations,counts.encodings);
    console.error('activation costs',JSON.stringify({...counts,activationHits,activationBytesAvoided}));
    return {contraction,semantics,reference,adapter:source('tools/encoded-rows.cpp'),
      codecs:[...codecs].sort(([a],[b])=>a-b),
      requests:activations+activationHits,rowProducts:counts.rowProducts};
  }};
});
assert.equal(receipt.profile,ordered.profile);
assert.notEqual(receipt.binding,ordered.binding);
assert.deepEqual(receipt.tokens,ordered.tokens);
assert.equal(receipt.steps.length,ordered.steps.length);
for(const [i,s] of receipt.steps.entries()){
  assert.notEqual(s.successor,ordered.steps[i].successor);
  assert.equal(s.observations,ordered.steps[i].observations);
  assert.equal(s.words,ordered.steps[i].words);
}
console.log(JSON.stringify(receipt,null,2));
