// Disjoint immutable acquisition can be outstanding while a port checks
// another leaf. Only the check touches the port's verifier. Publication
// still depends on the reduction across the complete disclosed leaf axis.
import assert from 'node:assert/strict';
import {support,lowerSupport} from './support.mjs';

export function overlap({steps,roots,release},difference){
  const view=steps[roots[0].step];
  const [proof,barrier]=view.args.map(x=>steps[x.step]);
  const read=steps[proof.args[0].step],claim=steps[read.args[0].step];
  assert.deepEqual([claim.op,read.op,proof.op,barrier.op,view.op],['match','acquire','check','join','publish']);
  assert.deepEqual(barrier.args,[{step:proof.step}]);
  assert.deepEqual(release[view.step],[proof.step,barrier.step]);
  assert.deepEqual(steps.filter(s=>s.args.some(a=>a.step===read.step)),[proof]);
  for(const step of [read,claim,proof]){
    assert.deepEqual(step.axes,barrier.bound);
    assert.deepEqual(step.bound,[]);
  }
  const independent=difference(proof.axes,barrier.axes);
  assert.deepEqual(independent,barrier.bound);
  assert(independent.length);
  // Equal stride is established per grant. A balanced partition has
  // ceil(leaves / ports) checks on its longest chain, the counting bound.
  const inputs={ordinal:'index',ports:'count'};
  const program=support({inputs,operators:{
    residue:{args:['index','count'],result:'port',pure:true}
  },expressions:{owner:['residue','ordinal','ports']},roots:['owner']});
  return {program,independent,read:read.step,service:proof.step,barrier:barrier.step};
}
export function coordinates({program}){
  const {lines,outputs}=lowerSupport(program,['index','ports.length'],{residue:(i,n)=>i+'%'+n});
  assert.equal(outputs.length,1);
  return [...lines,'return ports['+outputs[0]+'];'].join('\n');
}
