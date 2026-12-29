// Compose one logical plan across independently sealed physical receipts.
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {canonicalJson} from '../node_modules/prism-code/src/archive.mjs';
import {flowAddress} from './flow-integrity.mjs';
const hash=value=>kappa(Buffer.from(canonicalJson(value)));

// The Console advertises its current verifier capacity on refusal. The
// logical DAG is independent of this physical verification boundary.
export function limit(evidence){
  assert.equal(evidence.refused,true);
  const item=evidence.contradictions.find(c=>c.code==='FLOW_INVALID_STEPS');
  const n=Number(item?.message.match(/bounded DAG verifier limit \((\d+)\)/)?.[1]);
  assert.ok(Number.isSafeInteger(n)&&n>1);
  return n;
}

// Each incoming edge references a particular verified producer, including
// the producing checkpoint and the consumer. A continuation also commits
// to the preceding receipt, even for a run of independent operations.
export function next(plan,prior,bound){
  const {steps,...header}=plan;
  const known=new Map();
  for(const s of steps){
    assert.ok(!known.has(s.id)&&s.requires.every(id=>known.has(id)),s.id);
    known.set(s.id,s);
  }
  let offset=0,last;
  const origins=new Map();
  function part(){
    assert.ok(offset<steps.length);
    const remaining=steps.slice(offset,offset+bound-Number(offset>0));
    if(!offset)return {...header,steps:remaining};
    const incoming=[];
    let id='import';
    while(known.has(id))id+='-';
    const projected=remaining.map(s=>{
      const local=[];
      let remote=false;
      for(const key of s.requires){
        if(origins.has(key)){
          incoming.push([origins.get(key),key,s.id]);
          remote=true;
        }else local.push(key);
      }
      if(remote)local.unshift(id);
      return {...s,requires:local};
    });
    const bridge={id,payloadKappa:hash({last,offset,incoming}),requires:[]};
    return {...header,steps:[bridge,...projected]};
  }
  assert.ok(Number.isSafeInteger(bound)&&bound>1);
  for(const {checkpoint,verification} of prior){
    const expected=part();
    last=flowAddress(checkpoint);
    assert.equal(verification.verified,true);
    assert.deepEqual(verification.contradictions,[]);
    assert.equal(verification.admissionKernelVersion,checkpoint.admissionKernelVersion);
    assert.equal(checkpoint.credits,expected.initialCredits);
    assert.deepEqual(checkpoint.steps.map(({id,payloadKappa,requires})=>({id,payloadKappa,requires})),expected.steps);
    const originals=expected.steps.slice(Number(offset>0));
    for(const s of originals)origins.set(s.id,last);
    offset+=originals.length;
  }
  return offset===steps.length?null:part();
}
