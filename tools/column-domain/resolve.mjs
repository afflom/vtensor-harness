// Specialize the same residual compiler used by Desktop and ARM64. Each
// empirical condition has its own producer and evidence address. A false
// condition gives no authority to issue a performance release.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {proofProgram} from '../../prism/obligations/resolution.mjs';

export function compileGate(blocks){
  const definitions=[],ports=new Map();
  function rule(claim,law=null,deps=null){
    const id=definitions.length;
    definitions.push({claim,law,deps});
    return id;
  }
  const prerequisites=[];
  for(const [name,observations] of Object.entries(blocks)){
    assert(observations.length);
    const axes=observations.map(({workload,clock})=>[workload,clock]);
    const evidence=axes.map(([workload,clock])=>rule(JSON.stringify([name,workload,clock])));
    const gain=rule(JSON.stringify([name,'improvement']));
    ports.set(name,{axes,evidence,gain});
    prerequisites.push(rule(name,'no regression on any endpoint and at least one improvement',[...evidence,gain]));
  }
  assert(prerequisites.length);
  const root=rule('eligible','all required comparisons',prerequisites);
  const specialize=proofProgram(definitions);
  return trials=>{
    const given=new Map();
    assert.deepEqual(Object.keys(trials),[...ports.keys()]);
    for(const [name,records] of Object.entries(trials)){
      const {axes,evidence,gain}=ports.get(name);
      assert.deepEqual(records.map(({workload,clock})=>[workload,clock]),axes);
      const improvements=[];
      for(const [i,record] of records.entries()){
        const {control,candidate,pairs}=record;
        assert(Number.isSafeInteger(pairs)&&pairs>0);
        assert([control,candidate].every(t=>Number.isFinite(t)&&t>0));
        const claim=definitions[evidence[i]].claim;
        if(candidate<=control)given.set(claim,identity(record));
        if(candidate<control)improvements.push([claim,identity(record)]);
      }
      if(improvements.length)given.set(definitions[gain].claim,identity(improvements));
    }
    const {plan,evaluated}=specialize(given);
    const missing=plan.supports[plan.references[root]].map(i=>JSON.parse(definitions[i].claim));
    const eligible=!plan.residual.includes(root);
    assert.equal(eligible,missing.length===0);
    return {eligible,missing,program:plan.program,evaluated};
  };
}

// The caller verifies the sealed measurements before entering this gate.
export function resolve(selection){
  const {independent,combined}=selection;
  const inputs={independent:independent.observations,combined:combined.observations};
  const result=compileGate(inputs)(inputs);
  assert.equal(result.eligible,selection.promote);
  const selected=result.eligible?combined.candidate:combined.control;
  assert.equal(selected,selection.selected);
  return {...result,selected};
}
