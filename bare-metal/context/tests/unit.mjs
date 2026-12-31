// Verify closure at the artifact boundary independently of source lowering.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {frameUnit} from '../system/unit.mjs';
const board=JSON.parse(readFileSync('system/board.json')).admission.prismModel.facets.desiredState.execution;
const original=frameUnit(board);
const unit=board.frameUnit;
const alias=structuredClone(board);
alias.frameUnit.interfaces.runtime.reverse();
alias.frameUnit.linkage=Object.fromEntries(Object.entries(unit.linkage).reverse());
assert.deepEqual(frameUnit(alias),original);
let refused=0;
const reject=f=>{
  const next=structuredClone(board);
  f(next.frameUnit,next.memory);
  assert.throws(()=>frameUnit(next),assert.AssertionError);
  refused++;
};
for(const id of Object.keys(unit.linkage)){
  reject(u=>delete u.linkage[id]);
  reject(u=>delete u.interfaces[id]);
  reject(u=>u.interfaces[id].push(id));
  reject(u=>u.linkage[id]='opaque');
  for(const dep of unit.interfaces[id]){
    reject(u=>u.interfaces[id]=u.interfaces[id].filter(x=>x!==dep));
    reject(u=>u.interfaces[id].push(dep));
  }
}
for(const key of Object.keys(unit))reject(u=>delete u[key]);
reject(u=>u.interfaces.observation.push('foreign'));
reject(u=>u.origins.generated=u.origins.runtime);
reject(u=>u.configuration.from[0]='platform');
reject(u=>u.configuration.section='text');
reject(u=>u.configuration.symbol+=';');
reject(u=>u.source='extern');
reject(u=>u.target='unbound');
reject((u,m)=>m.sections=m.sections.filter(([name])=>name!==u.configuration.section));
console.log('Verified canonical frame composition and refused',refused,'invalid bindings');
