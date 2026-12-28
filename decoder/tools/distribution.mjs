// The immutable service release and the portable decoder have independent
// evidence. Bind the actual assembled inputs, including shared operands and
// the browser module, without changing the service model or its receipt.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {canonicalJson} from '../node_modules/prism-code/src/archive.mjs';
import {flowAddress} from './flow-integrity.mjs';
import {requests} from './leaf-contract.mjs';
import {patchSet} from './release-contract.mjs';

const read=name=>JSON.parse(readFileSync(name));
const hash=value=>kappa(Buffer.from(canonicalJson(value)));
export function request(){
  const inputs=read('distribution.json');
  const service=read('prism/production-flow.json');
  const browser=read('prism/linked-text.json').portable.bundle;
  const parent=flowAddress(service.checkpoint);
  assert.equal(service.verification.verified,true);
  assert.deepEqual(service.verification.contradictions,[]);
  assert.equal(inputs.host,parent);
  const files=Object.fromEntries(inputs.paths.map(name=>[name,kappa(readFileSync(name))]));
  assert.equal(files['dist/portable-text.mjs'],browser);
  const definitions=patchSet();
  const {production}=requests;
  const steps=[...production.steps];
  const leaves=new Set(),seen=new Set();
  for(const {id,requires} of steps){
    assert.ok(!seen.has(id)&&requires.every(key=>seen.has(key)),id);
    seen.add(id);leaves.add(id);
    for(const dep of requires)leaves.delete(dep);
  }
  steps.push({id:'released-service',payloadKappa:parent,requires:['application']},
    {id:'decoder-sources',payloadKappa:definitions,requires:[...leaves]},
    {id:'decoder-module',payloadKappa:browser,requires:['decoder-sources']},
    {id:'decoder-package',payloadKappa:hash({inputs,files}),requires:['decoder-module','released-service']});
  return {...production,steps};
}
// The Console advertises its current verifier capacity on refusal. The
// logical DAG is independent of this physical verification boundary.
export function limit(evidence=read('prism/decoder-limit.json')){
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
export function verify(receipts=read('prism/decoder-receipts.json')){
  const plan=request();
  assert.equal(next(plan,receipts,limit()),null,'Unverified decoder suffix');
  return {root:receipts.at(-1).checkpoint.checkpointKappa,steps:plan.steps.length,
    receipts:receipts.length,distribution:plan.steps.at(-1).payloadKappa};
}
if(import.meta.main)console.log(JSON.stringify(verify()));
