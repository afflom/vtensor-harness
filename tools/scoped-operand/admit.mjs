// Evidence belongs to the verifier. Proposals can express dependencies,
// but cannot supply their own references, scope, worker or price evidence.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {contract} from './policy.mjs';
import {bind,compile} from '../platform/propose.mjs';
import {preflight} from '../platform/review.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {graph,read,sources} from '../headers/verify.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
export const path='prism/scoped-operand';
const law=sources(['tools/platform/propose.mjs','prism/obligations/proposal.mjs',
  'prism/obligations/resolution.mjs','prism/obligations/support.mjs',
  'src/prism/execution.mjs','tools/scoped-operand/policy.mjs','tools/scoped-operand/admit.mjs']);

export function application(request,receipt,platform){
  assert(platform.trial.current);
  assert(platform.targets.some(t=>t.api===request.target&&t.model===prior.worker.modelKappa));
  assert.equal(platform.trial.selected,prior.worker.workerSha256);
  const evaluate=bind(request,contract,receipt);
  const reference=['prefill','stream'].map(task=>read('prism/ordered',task));
  const definitions={
    platform:[platform.platform,platform.sharedStandards,law],
    release:[prior.worker,prior.wasmSha256,platform.shell.receipt],
    producer:sources(['prism/products/rows.rs']),
    consumer:sources(['pages/activations/src/lib.rs','tools/linear-use/lower.mjs']),
    domain:read('prism/linear-use','projection'),
    numerics:reference,
    failures:read('prism/linear-use','withdraw'),
    price:sources(['tools/proof-owner/protocol.mjs','tools/proof-owner/verify.mjs',
      'tools/column-domain/resolve.mjs','tools/column-domain/settle.mjs']),
    accounting:[read('prism/graph-cost','permission'),sources(['prism/obligations/proof-ledger.mjs'])]
  };
  assert.deepEqual(Object.keys(definitions),Object.keys(contract.inputs));
  const facts=new Map(Object.entries(definitions).map(([k,v])=>[k,identity(v)]));
  const approval=evaluate(facts);
  assert(approval.admitted&&approval.scope===contract.outcome);
  const refusals=[];
  for(const name of facts.keys()){
    const remaining=new Map(facts);remaining.delete(name);
    const denied=evaluate(remaining);
    assert(!denied.admitted);
    assert.deepEqual(denied.missing,[name]);
    assert.notEqual(denied.terms.at(-1),approval.terms.at(-1));
    refusals.push(denied.program);
  }
  assert.deepEqual(evaluate(facts),approval);
  const {steps,...decision}=approval;
  return graph([['guest',[],receipt],...steps,['admission',['guest',steps.at(-1)[0]],{decision,refusals}]]);
}
export async function admit(action,platform){
  const request=read(path,'proposal');
  if(action==='compile'){
    const file=join(path,'admission.json');
    assert(!existsSync(file));
    writeRecord(file,await compile(request,contract));
  }
  const plan=application(request,read(path,'admission'),platform??await preflight());
  if(action==='issue'||action==='compile'){
    const file=join(path,'permission.json');
    assert(!existsSync(file));
    const result=await issue(plan);
    check(plan,result);
    writeRecord(file,result);
  }
  return check(plan,read(path,'permission'));
}
if(import.meta.main)console.log(await admit(process.argv[2]));
