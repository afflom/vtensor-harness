import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verify,request,next,limit} from '../tools/distribution.mjs';
import proofs from '../prism/decoder-receipts.json' with {type:'json'};
import service from '../prism/production-flow.json' with {type:'json'};

test('the decoder distribution binds its own inputs and the independently released service',()=>{
  const result=verify();
  const plan=request();
  assert.equal(result.steps,plan.steps.length);
  assert.notEqual(result.root,service.checkpoint.checkpointKappa);
  assert.throws(()=>verify([service]));
  const revoked=structuredClone(proofs);
  revoked.at(-1).verification.verified=false;
  assert.throws(()=>verify(revoked));
  assert.throws(()=>verify(proofs.slice(0,-1)));
  assert.throws(()=>verify([...proofs,proofs[0]]));
});

test('cross-checkpoint dependencies and their order survive bounded verification',()=>{
  const plan=request(),bound=limit();
  const before=proofs.slice(0,1);
  const suffix=next(plan,before,bound);
  assert.ok(suffix.steps.length<=bound);
  const second=plan.steps.slice(bound,bound+suffix.steps.length-1);
  const prior=plan.steps.slice(0,bound).map(s=>s.id);
  const step=second.find(s=>s.requires.some(id=>prior.includes(id)));
  const key=step.requires.find(id=>prior.includes(id));
  step.requires=step.requires.filter(id=>id!==key);
  assert.notEqual(next(plan,before,bound).steps[0].payloadKappa,suffix.steps[0].payloadKappa);
  assert.throws(()=>next(plan,proofs,bound));
  assert.throws(()=>next(request(),proofs.toReversed(),bound));
});
