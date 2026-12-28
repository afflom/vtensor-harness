import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import receipt from '../prism/row-flow.json' with {type:'json'};
import model from '../prism/harness-model.json' with {type:'json'};

test('the provider joins checked coordinate sharing and ordered attention',()=>{
  const {checkpoint, verification} = receipt;
  assert.equal(verification.verified,true);
  assert.deepEqual(verification.contradictions,[]);
  assert.equal(checkpoint.credits,model.facets.desiredState.flowControl.initialCredits);
  const expected=[
    ['coordinates','prism/products/symbols.rs',[]],
    ['sharing','tools/packed.patch',['coordinates']],
    ['products','native/packed.rs',['sharing']],
    ['projections','tools/check-packed.rs',['products']],
    ['row','prism/products/weighted.rs',[]],
    ['pivot','native/mean.patch',['row']],
    ['equivalence','native/check-mean.rs',['pivot']],
    ['provider','native/provider.sh',['equivalence','projections']]
  ].map(([id,path,requires])=>({id,requires,payloadKappa:kappa(readFileSync(new URL('../'+path,import.meta.url)))}));
  assert.deepEqual(checkpoint.steps.map(({id,requires,payloadKappa})=>({id,requires,payloadKappa})),expected);
});

test('fresh row comparison is bound to this release and the same input',()=>{
  const {mean,reference,candidate}=JSON.parse(readFileSync(new URL('../prism/ordered-row-trial.json',import.meta.url)));
  assert.equal(candidate.modelKappa,model.modelKappa);
  assert.notEqual(candidate.runtime,reference.runtime);
  assert.ok(candidate.fresh>0 && candidate.cached===0);
  for(const key of ['request','weights','fresh','cached','scores','first','expected']){
    assert.deepEqual(candidate[key],reference[key]);
  }
  assert.equal(candidate.first.trim(),candidate.expected);
  assert.equal(candidate.correctFirst,true);
  assert.deepEqual(mean.map(run=>run.arm),['reference','shared','shared','reference']);
  for(const run of mean){
    assert.equal(run.visits,mean[0].visits);
    assert.equal(run.width,mean[0].width);
    assert.ok(run.cpuNs>0 && run.elapsedNs>0);
  }
});
