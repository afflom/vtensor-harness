// Compile only shared *prerequisites*. An admitted target, its actual
// realization and its invocation grants always have separate identities.
import {proofProgram} from './resolution.mjs';
import {identity} from '../../src/prism/intent.mjs';

export function platform(targets,catalog){
  const witnesses=new Map();
  const rules=[],ports=new Map(),outputs=new Map(),standards=new Map();
  function declare(key,law=null,deps=null){
    const claim=identity(key);
    if(ports.has(claim))throw Error('Ambiguous platform claim');
    ports.set(claim,rules.length);
    return rules.push({claim,law,deps})-1;
  }
  for(const {model,api,emission,implementation,kernel,requirements} of targets){
    if(!api||!model||!implementation||!kernel||!emission||!requirements.length||outputs.has(api))
      throw Error('Invalid target binding');
    const scope=[model,api];
    const standardInputs=requirements.map(id=>{
      const key=identity([kernel,id]);
      if(!standards.has(key))standards.set(key,declare(['catalog',kernel,id]));
      if(!catalog.has(id))throw Error('Unknown standard');
      witnesses.set(standards.get(key),catalog.get(id));
      return standards.get(key);
    });
    const modelInput=declare(['model',...scope,emission]);
    const linkedInput=declare(['realization',...scope,implementation]);
    witnesses.set(modelInput,identity([model,emission]));
    witnesses.set(linkedInput,implementation);
    const contract=declare(['profile',...scope],'admitted standards and transition law',[modelInput,...standardInputs]);
    const target=declare(['binding',...scope],'linked target realization',[contract,linkedInput]);
    outputs.set(api,{modelInput,linkedInput,contract,target});
  }
  const specialize=proofProgram(rules);
  return {rules,outputs,standards,resolve(inputs){
    const facts=new Map();
    for(const [i,address] of inputs){
      if(!witnesses.has(i)||address!==witnesses.get(i))throw Error('Invalid platform evidence');
      facts.set(rules[i].claim,address);
    }
    return specialize(facts);
  }};
}

// Specialize the same evidence interpreter for the selected operation.
// A new invocation supplies a new evidence map. No previous truth value
// is inherited. Failing a premise invalidates only its dependent terms.
export function operation(model,api,action){
  if(!api.operations.includes(action))throw Error('Undeclared operation');
  const rules=[],leaves=new Map(),facets=new Map(),scope=[model,api.uri,action];
  for(const {facet,all=[],on={}} of api.contracts){
    if(facets.has(facet))throw Error('Duplicate operation facet');
    const deps=[...all,...(Object.hasOwn(on,action)?on[action]:[])].map(name=>{
      if(!leaves.has(name))leaves.set(name,rules.push({claim:identity([...scope,'input',name]),law:null,deps:null})-1);
      return leaves.get(name);
    });
    facets.set(facet,rules.push({claim:identity([...scope,'facet',facet]),law:'all required observations',deps})-1);
  }
  const root=rules.push({claim:identity(scope),law:'complete facet mask',deps:[...facets.values()]})-1;
  const specialize=proofProgram(rules);
  return {leaves,facets,root,resolve(values){
    const evidence=new Map();
    for(const [name,i] of leaves)if(Object.hasOwn(values,name)&&values[name]===true)
      evidence.set(rules[i].claim,rules[i].claim);
    const {plan,evaluated}=specialize(evidence);
    const missing=plan.supports[plan.references[root]];
    const checks=Array.from(leaves).filter(([,i])=>missing.includes(i)).map(([key])=>key);
    return {established:!plan.residual.includes(root),checks,evaluated,term:plan.terms[root],
      blocked:Array.from(facets).filter(([,i])=>plan.residual.includes(i)).map(([name])=>name)};
  }};
}
