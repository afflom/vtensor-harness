import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {stage} from '../tools/stage-computation.mjs';
import model from '../prism/harness-model.json' with {type:'json'};
import {product} from '../src/prism/qwen.mjs';
import {tensorContract} from '../src/prism/computation.mjs';
import {address} from '../src/prism/admission.mjs';

const directory=mkdtempSync(resolve('.test-computation-'));
after(()=>rmSync(directory,{recursive:true,force:true}));
stage(directory);
const load=name=>import(pathToFileURL(resolve(directory,'src/prism/'+name+'.mjs')));
const {sequenceGrants}=await load('grant');
const {nativeHost,sequenceCapability}=await load('provider');
const {execution}=model.facets.desiredState;
const request={messages:[{role:'user',content:'private input'}]};
const done={choices:[{index:0,delta:{content:'reply'},finish_reason:'stop'}],
  usage:{prompt_tokens:1,completion_tokens:1,total_tokens:2}};

test('model operations, authorization and actual graph are all required for generation',()=>{
  const activation=nativeHost(1);
  assert.throws(()=>sequenceGrants(product.root,undefined,execution.browserGraph,activation),/Mismatched/);
  for(const invalid of [tensorContract.operation,model.facets.api.embedded.uri,'invented',null])
    assert.throws(()=>sequenceGrants(product.root,undefined,invalid),/Unknown/);
  for(const [target,api] of Object.entries(model.facets.api)){
    if(!api.operations?.includes('generate'))continue;
    const provider=execution[target+'Graph'];
    assert.equal(sequenceCapability(provider).target,target);
    const reserve=sequenceGrants(product.root,undefined,provider);
    const g=reserve(request,product.context);
    assert.throws(()=>g.finish('ok'),/Incomplete/);
    g.chunk(done);
    const {kappa,...receipt}=g.finish('ok');
    assert.equal(address(receipt),kappa);
    assert.equal(receipt.verification.modelKappa,tensorContract.modelKappa);
    assert.deepEqual(receipt.verification.events,['bind','plan','admit','witness','verify','settle']);
    assert.equal(receipt.verification.scope,execution.sequence.confirmation);
    const cancelled=reserve(request,product.context).finish('cancelled');
    assert.deepEqual(cancelled.verification.events.slice(-2),['cancel','discard']);
  }
});

test('a witnessed reply with a pending transfer must discard and invalidate the physical provider',()=>{
  const reserve=sequenceGrants(product.root,undefined,execution.browserGraph);
  const g=reserve(request,product.context,()=>({unconfirmed:1}));
  g.chunk(done);
  assert.throws(()=>g.finish('ok'),/Unconfirmed/);
  assert.deepEqual(g.finish('error').verification.events.slice(-3),['witness','mismatch','discard']);
  assert.throws(()=>reserve(request,product.context),/open in Cold/);
});
