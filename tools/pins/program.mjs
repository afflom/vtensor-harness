import assert from 'node:assert/strict';
import {buildObligations} from '../build-obligations.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {modelKappa} from '../../src/prism/admission.mjs';
import {demand,bindDemand,residence} from '../../prism/obligations/demand.mjs';
import equations from '../../prism/obligations/equations.json' with {type:'json'};

const formal=variable=>identity({modelKappa,variable});
export function incidence(){
  return {consumer:formal('invocation'),port:0,access:'immutable',
    operand:formal('operand'),representation:formal('representation'),
    authority:formal('worker'),lease:formal('publication'),
    requires:[formal('ordered predecessor'),formal('bound coordinate')]};
}

// Fold ordered occurrences by exact publication. For the pinned relation,
// anyUse(held) of the prefix is a sufficient statistic. The prefix is not
// another eligible requester. Its only live evidence is an existing hold.
// Demand and preparation are resolved before the first physical grant.
export function program(){
  const spec=incidence();
  const plan=demand({
    axes:['occurrence'],
    sources:[['published','view','immutable',[]],['position','coordinate','seed',['occurrence']]],
    instructions:{extend:{inputs:['view','view','coordinate'],output:'grant',law:identity(equations)}},
    nodes:{grant:['extend','published','published','position']},
    observations:[['grant','grant',['occurrence']]]
  });
  const region=residence(plan,plan.manifest.roots[0].write);
  const {manifest,key}=bindDemand(plan,spec.consumer,()=>spec,({port})=>
    port===spec.port?spec.requires:[]);
  const reads=manifest.uses.map(({consumer,port,dependencies})=>({...spec,consumer,port,requires:dependencies}));
  const {record,bytes}=buildObligations(reads);
  assert.equal(record.key,key);
  assert.equal(manifest.uses.length,region.operands.length);
  assert.equal(manifest.views.length,region.scopes[0].borrow.length);
  assert.deepEqual(region.scopes[0].borrow,region.scopes[0].drain);
  const {memory}=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  return {record,encoded:bytes.toString('base64'),memory:memory.buffer.byteLength,region};
}
