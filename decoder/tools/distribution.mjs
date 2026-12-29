// The immutable service release and the portable decoder have independent
// evidence. Bind the actual assembled inputs, including shared operands and
// the browser module, without changing the service model or its receipt.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {canonicalJson} from '../node_modules/prism-code/src/archive.mjs';
import {flowAddress} from './flow-integrity.mjs';
import {next,limit as capacity} from './flow-parts.mjs';
import {requests} from './leaf-contract.mjs';
import {patchSet} from './release-contract.mjs';

const read=name=>JSON.parse(readFileSync(name));
const hash=value=>kappa(Buffer.from(canonicalJson(value)));
// The reference decoder may have been compiled under a different application
// release. Native observations must name the application in the host graph.
export function serviceModel(service=read('prism/production-flow.json')){
  const records=[...(service.prior??[]),service];
  const applications=[];
  for(const {checkpoint,verification} of records){
    flowAddress(checkpoint);
    assert.equal(verification.verified,true);
    assert.deepEqual(verification.contradictions,[]);
    applications.push(...checkpoint.steps.filter(step=>step.id==='application'));
  }
  assert.equal(applications.length,1);
  const [{payloadKappa,requires}]=applications;
  assert.deepEqual(requires,[]);
  assert.equal(payloadKappa,read('prism/verification.json').modelKappa);
  return payloadKappa;
}
export function request(){
  const inputs=read('distribution.json');
  const service=read('prism/production-flow.json');
  const browser=read('prism/linked-text.json').portable.bundle;
  const parent=flowAddress(service.checkpoint);
  serviceModel(service);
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
export {next};
export const limit=(evidence=read('prism/decoder-limit.json'))=>capacity(evidence);
export function verify(receipts=read('prism/decoder-receipts.json')){
  const plan=request();
  assert.equal(next(plan,receipts,limit()),null,'Unverified decoder suffix');
  return {root:receipts.at(-1).checkpoint.checkpointKappa,steps:plan.steps.length,
    receipts:receipts.length,distribution:plan.steps.at(-1).payloadKappa};
}
if(import.meta.main)console.log(JSON.stringify(verify()));
