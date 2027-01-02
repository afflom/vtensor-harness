// Evidence belongs to the verifier. Proposals can express dependencies,
// but cannot supply their own references, scope, worker or price evidence.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {contract} from './policy.mjs';
import {programs} from './account.mjs';
import {fields} from './lower.mjs';
import {bind,compile} from '../platform/propose.mjs';
import {preflight} from '../platform/review.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {graph,read,sources} from '../headers/verify.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
const path='prism/graph-cost';
const files=['prism/obligations/proposal.mjs','prism/obligations/elapsed.mjs','prism/obligations/resolution.mjs',
  'prism/obligations/observation.mjs','prism/obligations/support.mjs','src/prism/execution.mjs',
  'tools/platform/propose.mjs',...['admit.mjs','policy.mjs','account.mjs','lower.mjs','build.sh',
  'probe.mjs','qualify.sh','protocol.mjs'].map(f=>'tools/graph-cost/'+f)];

export function application(request,receipt,platform){
  assert(platform.trial.current);
  assert(platform.targets.some(t=>t.api===request.target&&t.model===prior.worker.modelKappa));
  assert.equal(platform.trial.selected,prior.worker.workerSha256);
  const evaluate=bind(request,contract,receipt);
  const reference=['prefill','stream'].map(task=>read('prism/ordered',task));
  const definitions={
    platform:[platform.platform,platform.sharedStandards],
    release:[prior.worker,prior.wasmSha256,platform.shell.receipt],
    clocks:programs,
    transport:sources(['prism/obligations/proof-ledger.mjs','tools/proof-owner/verify.mjs']),
    occupancy:reference.map(r=>[r.runtimePeakBytes,r.transportPeakBytes,r.counters.poolPeakBytes]),
    dense:[fields,sources(['tools/graph-cost/lower.mjs'])],
    routed:reference.map(r=>[r.counters.routeMacs,r.counters.transportColumns]),
    reference,observer:sources(files)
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
