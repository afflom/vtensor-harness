// Compose one logical plan across independently sealed physical receipts.
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {canonicalJson} from '../node_modules/prism-code/src/archive.mjs';
import {flowAddress} from './flow-integrity.mjs';
const hash=value=>kappa(Buffer.from(canonicalJson(value)));

// The Console advertises its current verifier capacity on refusal. The
// logical DAG is independent of this physical verification boundary.
export function limit(evidence){
  assert.equal(evidence.refused,true);
  assert.equal(evidence.code,'FLOW_SEMANTIC_VALIDATION_FAILED');
  assert(Array.isArray(evidence.contradictions));
  const [item,...others]=evidence.contradictions;
  assert(item&&others.length===0,'Ambiguous verifier refusal');
  assert.equal(item.prism,'flow-control');
  assert.equal(item.code,'FLOW_INVALID_STEPS');
  const n=Number(item.message.match(/bounded DAG verifier limit \((\d+)\)$/)?.[1]);
  assert.ok(Number.isSafeInteger(n)&&n>1);
  return n;
}

// Check transport integrity of the immutable portion once per review. Only the private
// snapshot survives. No author-supplied array or checkpoint is retained.
export function prepareReceipts(prior){
  const snapshot=structuredClone(prior.map(({checkpoint,verification})=>({checkpoint,verification})));
  for(const {checkpoint} of snapshot){
    assert.match(checkpoint.specVersion,/\S/);
    assert.match(checkpoint.admissionKernelVersion,/\S/);
    assert.equal(checkpoint.specVersion,snapshot[0].checkpoint.specVersion,'Mixed Console editions');
    assert.equal(checkpoint.admissionKernelVersion,snapshot[0].checkpoint.admissionKernelVersion);
  }
  const seals=snapshot.map(({checkpoint,verification})=>{
    assert(!checkpoint.refused);
    assert.equal(checkpoint.totalSteps,checkpoint.steps.length);
    const address=flowAddress(checkpoint);
    assert.equal(verification.verified,true);
    assert.deepEqual(verification.contradictions,[]);
    assert.equal(verification.admissionKernelVersion,checkpoint.admissionKernelVersion);
    const steps=checkpoint.steps.map(({id,payloadKappa,requires})=>({id,payloadKappa,requires}));
    return {address,credits:checkpoint.credits,steps};
  });
  return {
    seal:seals.at(-1)?.address,
    resolve:(plan,bound)=>resolve(plan,seals,bound)
  };
}

export function next(plan,prior,bound){
  return prepareReceipts(prior).resolve(plan,bound);
}

// Each incoming edge references a particular verified producer, including
// the producing checkpoint and the consumer. A continuation also commits
// to the preceding receipt, even for a run of independent operations.
function resolve(plan,seals,bound){
  const {steps,...header}=plan;
  assert(Array.isArray(steps));
  const known=new Map();
  for(const s of steps){
    assert(Array.isArray(s.requires));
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
      for(const [position,key] of s.requires.entries()){
        if(origins.has(key)){
          // An import collapses remote edges at the front of the local
          // list. Commit their slots to preserve the original interleaving.
          incoming.push([origins.get(key),key,s.id,position]);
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
  for(const seal of seals){
    const expected=part();
    last=seal.address;
    assert.equal(seal.credits,expected.initialCredits);
    assert(isDeepStrictEqual(seal.steps,expected.steps),'Changed flow at '+last);
    const originals=expected.steps.slice(Number(offset>0));
    for(const s of originals)origins.set(s.id,last);
    offset+=originals.length;
  }
  return offset===steps.length?null:part();
}
