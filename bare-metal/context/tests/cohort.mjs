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

// Independently interpret a signed ternary contraction over two ordered
// coordinates. Neither the alphabet nor its origin is an SDK convention.
import {finite,lowerFinite,ranges} from '../../../prism/obligations/finite.mjs';
import {identity} from '../../../src/prism/intent.mjs';
const parameters={axes:['output','channel','outer','inner'],partition:['output'],
  reduce:['outer','inner'],write:['channel','output'],ports:[
    {axes:['channel','outer'],interval:[-5,4]},
    {axes:['inner','channel'],interval:[-1,1]},
    {axes:['inner','output','outer'],interval:[-2,2]}]};
const signed=finite(parameters);
assert.deepEqual(ranges(signed,{2:2,3:3},8).stages.at(-1),['-60','60']);
assert.throws(()=>ranges(signed,{2:2,3:3},6),/overflow/);
const foreign=structuredClone(signed);
foreign.cut.origin++;
const {key,...contents}=foreign;
foreign.key=identity(contents);
assert.notEqual(foreign.key,key);
assert.throws(()=>ranges(foreign,{2:2,3:3},8));
assert.throws(()=>lowerFinite(foreign,[1],{}));
assert.throws(()=>lowerSupport(structuredClone(graph),['x','y'],{add:()=>''}));
assert.throws(()=>lowerSupport(graph,['x','y','z'],{add:()=>''}));
assert.throws(()=>finite({...parameters,partition:['channel']}),/substitute/);
assert.throws(()=>lowerFinite(signed,[2],{}),/scope/);
const a=[-5,4],b=[1,-1,0],seen=[];
let resolving=false,table;
const nest=(axis,f)=>Array.from({length:[a,b][axis-2].length},(_,i)=>f(i));
const binding={
  tabulate:nest,domain:(n,start,f)=>Array.from({length:n},(_,i)=>f(start+i)),
  input:(s,[i])=>[a,b][s][i],multiply:(x,y)=>x*y,
  fold:(axis,f)=>resolving?nest(axis,f).reduce((x,y)=>x+y,0):0,
  index:(s,[j,i],outer,start)=>{assert.equal(s,2);assert.deepEqual(outer,[0]);seen.push([i,j]);return (j-i)-start;},
  lookup:([i,j],k)=>table[i][j][k]
};
table=lowerFinite(signed,[1],binding).build;
resolving=true;
const result=lowerFinite(signed,[1],binding).evaluate;
let reference=0;
const order=[];
for(const [i,x] of a.entries())for(const [j,y] of b.entries()){
  order.push([i,j]);
  reference+=x*y*(j-i);
  for(let m=-2;m<=2;m++)assert.equal(table[i][j][m+2],x*y*m);
}
assert.equal(reference,result);
assert.deepEqual(seen,order);
console.log('Matched ordered signed contraction, substituted domain, interval proof and certification refusals');

import {verifyPlacement} from './support-flow.mjs';
import {verifyWork} from '../system/algebra.mjs';
const placement=current.execution.equivalence.substitutions.algebra;
// Recover the first unrepresentable product for different carriers,
// independently of the actual model and its vocabulary or context.
for(const bits of [16,32,64]){
  const units=new Map([[0,{lanes:2,basis:'affine'}]]);
  const verify=(positions,rows)=>verifyWork(placement.price,units,[[0,0,0,4,rows]],positions,bits);
  const first=1n<<BigInt(bits-2);
  verify(first-1n,2);
  assert.throws(()=>verify(first,2),/unrepresentable/);
  assert.throws(()=>verify(0,1),/unrepresentable/);
}
verifyPlacement(id=>id,current,receipt,'support');
for(const corrupt of [
  a=>a.scope.prerequisites.physical.pop(),a=>a.scope.addresses[0].reverse(),
  a=>a.scope.relation=a.price.key,a=>a.scope.prerequisites.pricing=a.scope.relation,
  a=>a.contract.proof.stages[1].reverse(),a=>a.contract.graph.cut.retained.pop(),
  a=>a.contract.graph.graph.manifest.release[1].pop(),a=>a.contract.graph.region.scopes[0].borrow.pop(),
  a=>a.price.manifest.steps.find(s=>s.operation==='less').inputs.reverse(),
  a=>a.price.manifest.lifetimes[0].pop(),a=>a.price.manifest.steps.find(s=>s.operation==='quote').inputs[0]--
]){
  const forged=structuredClone(placement);
  corrupt(forged);
  const model=structuredClone(current);
  model.execution.equivalence.substitutions.algebra=forged;
  assert.throws(()=>verifyPlacement(id=>id,model,{witness:{algebra:forged}},'support'));
}
