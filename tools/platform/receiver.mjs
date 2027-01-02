import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {bind,compile} from './propose.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {graph,read} from '../headers/verify.mjs';
import {seal} from '../graph-cost/protocol.mjs';

// The target fixes the input sorts, law, trusted receiver and outcome.
// A request supplies only its operation tree. Data bindings are local.
export function receiver(path,contract,witnesses){
  function application(request,receipt,authority){
    const evaluate=bind(request,contract,receipt);
    const definitions=witnesses(authority);
    for(const v of Object.values(definitions))assert(v!==undefined&&v!==null);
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
  async function admit(authority,action){
    const request=read(path,'proposal');
    if(action==='compile'){
      const file=join(path,'admission.json');
      assert(!existsSync(file));
      writeRecord(file,await compile(request,contract));
    }
    return seal(path,'permission',application(request,read(path,'admission'),authority),
      action==='issue'||action==='compile');
  }
  return {admit,application};
}
