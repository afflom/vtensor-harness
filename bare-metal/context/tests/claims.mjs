// Exhaustively delete, reorder and substitute effects in the admitted
// paths. Include type-preserving substitutions with the wrong observation.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {claims} from '../system/claims.mjs';

const spec=JSON.parse(readFileSync('system/board.json')).admission.prismModel.facets.desiredState.execution;
const plan=claims(spec);
const paths=c=>[c.publish,...Object.values(c.cases)];
const alphabet=new Set(paths(spec.claims).flat());
alphabet.add('unresolved');
let refused=0;
function reject(edit) {
  const model=structuredClone(spec);
  edit(model.claims,model.transport);
  assert.throws(()=>claims(model),assert.AssertionError);
  refused++;
}
for(const [p,path] of paths(spec.claims).entries()){
  for(const [i,op] of path.entries()){
    reject(c=>paths(c)[p].splice(i,1));
    reject(c=>paths(c)[p].splice(i,0,op));
    for(const alternative of alphabet)if(alternative!==op)
      reject(c=>paths(c)[p][i]=alternative);
    for(let j=i+1;j<path.length;j++)reject(c=>{
      const list=paths(c)[p];
      [list[i],list[j]]=[list[j],list[i]];
    });
  }
}
for(const guard of Object.keys(spec.claims.cases))reject(c=>delete c.cases[guard]);
reject(c=>c.cases['unknown device']=['deny']);
reject(c=>c.ownership='line number');
reject(c=>c.until='any line retired');
reject((_,t)=>t.events.completed|=2);
reject((_,t)=>t.registers.ack+=4);
reject((_,t)=>t.registers.interrupt-=4);
const reordered=structuredClone(spec);
reordered.claims.cases=Object.fromEntries(Object.entries(reordered.claims.cases).reverse());
assert.equal(claims(reordered),plan);
console.log('Rejected',refused,'invalid interrupt effect sequences, guards and physical bindings');
