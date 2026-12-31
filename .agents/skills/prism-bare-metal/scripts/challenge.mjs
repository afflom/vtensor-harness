// Review inputs and responses stay outside the repository. Only the human
// operator or the implementing agent supplies the public assessment.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ask,evidence,measurement,neon,published} from './review.mjs';

export function exchange(previous,assessment,revision,model){
  const task={
    review:'Act as a critical co-designer. Challenge the independent implementation proposal and your prior analysis. Give counterexamples, minimum sufficient invariants, a dependency and failure proof, and the cheapest decisive tests. Reject hidden callbacks and unpriced work. Identify assumptions that the supplied evidence does not prove.',
    challenge:'Evaluate the actual measured results against the original proposal, your objections, prior public evidence and the acceptance criteria. Identify regressions, missing controls and claims the data cannot support. Require a falsifying test for each remaining architectural uncertainty.'
  };
  assert(Object.hasOwn(task,previous.stage),'Unknown review stage');
  assert.equal(previous.revision,revision,'Review must be against the same public control');
  assert.equal(previous.model,model);
  assert(typeof previous.answer==='string'&&previous.answer.trim());
  assert(assessment?.trim(),'Supply a public technical assessment or numeric results');
  const {publicData}=evidence(revision);
  assert.equal(previous.decoder,publicData.decoder);
  return {stage:previous.stage==='review'?'challenge':'results',model,revision,decoder:previous.decoder,
    spec:previous.spec,kernel:previous.kernel,assessment,previous,question:task[previous.stage],publicData};
}
// Only forward the checked public measurement fields, never a raw trace.
export function comparison(control,load,read){
  const measured=measurement(load,read);
  const {decoder}=load('result');
  assert.match(decoder,/^blake3:[0-9a-f]{64}$/);
  assert.notEqual(decoder,control.decoder);
  assert.equal(measured.native.controlFirst.previous.decoder,control.decoder);
  assert.equal(measured.predecessor,control.firmware,'different measured control');
  return {decoder,...measured};
}
if(import.meta.main){
  const previous=JSON.parse(readFileSync(0,'utf8'));
  const {question,publicData,...next}=exchange(previous,process.argv[2],published(),neon());
  if(next.stage==='results'){
    const folder=process.argv[3];
    assert(folder,'The measured review requires the public comparison directory');
    next.candidate=comparison(publicData,key=>JSON.parse(readFileSync(folder+'/'+key+'.json')),
      name=>readFileSync(folder+'/'+name,'utf8'));
  }
  const answer=ask(next.model,question,{previous,assessment:next.assessment,publicData,candidate:next.candidate});
  console.log(JSON.stringify({...next,answer},null,2));
}
