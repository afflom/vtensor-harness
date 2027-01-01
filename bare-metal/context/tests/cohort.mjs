import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {support,lowerSupport} from '../../../prism/obligations/support.mjs';
import {verifySupport} from './support-flow.mjs';

const add={args:['size','size'],result:'size',pure:true};
const domain={inputs:{x:'size',y:'size'},operators:{add},expressions:{
  left:['add','x','y'],right:['add','x','y'],total:['add','left','right']
},roots:['total']};
const graph=support(domain);
const {lines}=lowerSupport(graph,['a','b'],{add:(a,b)=>a+'+'+b});
assert.deepEqual(lines,['let s2=a+b;','let s3=s2+s2;']);
assert.equal(support({...domain,operators:{add:{...add,pure:false}}}).manifest.steps.length,3);
assert.throws(()=>support({...domain,inputs:{x:'time',y:'size'}}),/incompatible/);
assert.throws(()=>support({...domain,roots:['left']}),/undemanded/);
assert.throws(()=>support({...domain,operators:{}}),/unknown/);
assert.throws(()=>lowerSupport(graph,[],{add:()=>''}),/unbound/);
assert.throws(()=>lowerSupport(graph,['a','b'],{}),/unbound/);
const current=JSON.parse(readFileSync('system/decoder.json')).admission.prismModel.facets.desiredState;
assert.equal(process.argv.length,3,'expected a continuation receipt');
const receipt=JSON.parse(readFileSync(process.argv[2]));
assert.deepEqual(receipt.witness.cohort,current.execution.equivalence.substitutions.cohort);
function check(mutate){
  const model=structuredClone(current);
  const proof=model.execution.equivalence.substitutions.cohort;
  mutate(proof.price.manifest);
  verifySupport(id=>id,model,{...receipt,witness:{...receipt.witness,cohort:proof}},'admission');
}
check(()=>{});
for(const change of [
  m=>m.steps.find(s=>s.operation==='less').operation='fits',m=>m.steps.reverse(),m=>m.steps.pop(),m=>m.lifetimes[0].pop(),
  m=>m.steps[0].inputs.reverse(),m=>m.steps[0].after=0,m=>m.outputs=[]
])assert.throws(()=>check(change));
console.log('Verified support quotient, effect order, live uses, units and execution bindings');
