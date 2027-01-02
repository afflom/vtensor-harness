// The linked family is the authority for the affected dense dispatches.
// Synchronization, gathering and other programs retain separate clocks.
import {readFileSync} from 'node:fs';
import {review} from './verify.mjs';
import {graph,sources,read} from '../headers/verify.mjs';
import {seal} from '../graph-cost/protocol.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import {lower} from './lower.mjs';
import {exposure} from '../platform/exposure.mjs';
import {GGML_TYPES} from '../../src/packer/gguf-uorc-packer.mjs';
import assert from 'node:assert/strict';

export function affected(diagnostic){
  const {proof}=lower();
  const observed=new Set(Object.values(diagnostic.costs).flatMap(phase=>Object.keys(phase.components.dispatch)));
  const effects=proof.symbols.map(([fn])=>{
    const codecs=Object.values(GGML_TYPES).filter(t=>'prism_'+t.name.toLowerCase()===fn);
    assert.equal(codecs.length,1);
    const names=[...observed].filter(k=>k.toLowerCase()===('MUL_MAT/'+codecs[0].name).toLowerCase());
    assert.equal(names.length,1);
    return {component:'dispatch',name:names[0]};
  });
  return exposure(diagnostic,effects);
}
const dir='prism/scoped-operand';
export function reconciliation(p,owner,observer){
  const {scopedTrial,diagnostic}=p;
  assert.deepEqual(owner.worker,prior.worker);
  assert.deepEqual(observer.worker,owner.worker);
  assert.equal(owner.base,prior.wasmSha256);
  const [control,candidate]=scopedTrial.modules;
  assert.equal(owner.base,control.module);
  assert.equal(owner.wasm,candidate.module);
  assert(!scopedTrial.modules.some(m=>m.module===observer.wasm));
  assert.equal(scopedTrial.selected,scopedTrial.eligible?owner.wasm:owner.base);
  const exposure=affected(diagnostic);
  const plan=graph([
    ['origin',[],{worker:owner.worker,wasm:owner.base}],
    ['instrument',['origin'],{observer,receipt:diagnostic.result}],
    ['comparison',['origin'],{owner,receipt:scopedTrial.receipt}],
    ['coverage',['instrument','comparison'],{exposure,code:sources([
      'tools/platform/exposure.mjs','tools/scoped-operand/review.mjs','src/packer/gguf-uorc-packer.mjs'
    ])}],
    ['review',['coverage','comparison'],scopedTrial]
  ]);
  return {exposure,plan};
}
export async function qualify(published,create=false){
  const p=await review(published);
  const {plan,exposure}=reconciliation(p,read(dir,'owner'),read('prism/graph-cost','owner'));
  if(!create)assert.deepEqual(published(dir+'/review.json'),read(dir,'review'));
  const receipt=await seal(dir,'review',plan,create);
  return {...p,exposure:{...exposure,receipt}};
}
if(import.meta.main){
  const {exposure,scopedTrial}=await qualify(f=>JSON.parse(readFileSync(f)),process.argv[2]==='issue');
  console.log(JSON.stringify({exposure,scopedTrial},null,2));
}
