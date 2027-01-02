// A proposal may compose the receiving target's laws. It cannot supply a
// law, a grant, an observation or its own definition of a satisfactory result.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {support} from './support.mjs';
import {proofProgram} from './resolution.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';
import admission from '../capabilities.json' with {type:'json'};

export function propose(request,contract){
  const {target,inputs,operators,outcome}=contract;
  assert.deepEqual(Object.keys(request).sort(),['expressions','output','target']);
  assert.equal(request.target,target.api,'Wrong target');
  const {expressions,output}=request;
  assert(Object.hasOwn(expressions,output));
  for(const expr of Object.values(expressions))
    assert(Array.isArray(expr)&&Object.hasOwn(operators,expr[0]),'Undeclared operation');
  const {manifest,types,key}=support({inputs,operators,expressions,roots:[output]});
  assert.deepEqual(types,[outcome],'Insufficient result');
  const ports=Object.keys(inputs);
  const defs=ports.map(input=>({claim:input,law:null,deps:null}));
  for(const {key:step,operation,inputs:args,results,after} of manifest.steps){
    assert.deepEqual(results,[defs.length]);
    const deps=after===null?args:[...args,...manifest.steps[after].results];
    defs.push({claim:step,law:identity([operation,operators[operation]]),deps});
  }
  const evaluate=proofProgram(defs);
  const resolve=evidence=>{
    for(const [name,value] of evidence)assert(ports.includes(name)&&typeof value==='string'&&isLabel(6,value));
    return evaluate(evidence).plan;
  };
  const proposal={contract:identity(contract),target,inputs,manifest,key,outcome};
  const {modelKappa:parent,...body}=structuredClone(admission.prismModel);
  const name='prism-proposal-'+identity(proposal).split(':')[1];
  const uri='uor://afflom/prisms/'+name;
  Object.assign(body,{prism:name,uri,operator:uri+'/operator',title:'Prism proposal admission'});
  body.facets.api.uri=uri;
  const desired=body.facets.desiredState;
  desired.identity.name=name;
  desired.proposal={parent,...proposal};
  const objects=defs.map((_,i)=>'Value'+i);
  const processes=manifest.steps.map(({operation},i)=>operation+i);
  const links=manifest.steps.flatMap(({inputs,results},i)=>[
    ...inputs.map((n,j)=>({from:processes[i],to:objects[n],label:'requires'+j})),
    ...results.map(n=>({from:processes[i],to:objects[n],label:'establishes'}))
  ]);
  body.facets.opl={objects,processes,links};
  const model={...body,modelKappa:identity(body)};
  return {model,ports,defs,resolve};
}
