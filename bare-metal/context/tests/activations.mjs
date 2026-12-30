import assert from 'node:assert/strict';
import {activationPrograms} from '../system/packets.mjs';
import {contractions} from '../system/rows.mjs';
import {lowerProjection} from '../system/projections.mjs';

export function checkActivations(execution,resolved,compiled,kappa,projection) {
  const {layouts}=contractions(execution.contractions,resolved,compiled.units,compiled.integer.outputs);
  const spec=execution.activations;
  const lower=s=>activationPrograms(s,resolved,layouts,kappa);
  const result=lower(spec);
  for(const name of ['packets','keys']) {
    assert.equal(result[name],compiled.files[name]);
    assert.doesNotMatch(result[name],/to_le_bytes|from_le_bytes|encode::|\[u8;/);
  }
  const ids=Object.keys(spec.equations);
  const grouped=ids.find(id=>spec.equations[id].sums);
  const paired=ids.find(id=>spec.equations[id].store==='binary16');
  assert.equal(result.keys.match(/PacketClass::/g).length,ids.length);
  assert.equal(result.packets.match(/pub fn make_/g).length,ids.length);
  const unordered=structuredClone(spec);
  unordered.equations=Object.fromEntries(Object.entries(unordered.equations).reverse());
  unordered.operations.reverse();
  assert.deepEqual(lower(unordered),result);
  for(const edit of [
    s=>s.ownership='perProjection',
    s=>s.onZeroDivisor='propagate',
    s=>s.arithmetic='binary16',
    s=>s.overflow='wrap',
    s=>s.operations.push('unverified'),
    s=>s.operations.push('abs'),
    s=>delete s.equations[grouped],
    s=>s.equations[paired]=s.equations[grouped],
    s=>s.equations[grouped].peak='maxAbs',
    s=>s.equations[grouped].inverse.reverse(),
    s=>s.equations[grouped].code[0]='nearestAway',
    s=>s.equations[grouped].sums='unsigned',
    s=>s.equations[paired].store='binary32',
    s=>s.equations[paired].scale=['div','peak','inverse'],
    s=>s.equations[paired].hidden='pass'
  ]) {
    const bad=structuredClone(spec);
    edit(bad);
    assert.throws(()=>lower(bad),String(edit));
  }
  for(const op of spec.operations) {
    const bad=structuredClone(spec);
    bad.operations=bad.operations.filter(x=>x!==op);
    assert.throws(()=>lower(bad),'missing activation capability '+op);
  }
  // Exercise the compiler past its provenance gate. Re-address each
  // counterexample and supply the matching dependency to the isolated IR.
  for(const [edit,diagnostic] of [
    [e=>e.scale=['div','one','inverse'],/cyclic/],
    [e=>e.inverse=['div','one','absent'],/unknown activation dependency/],
    [e=>e.code=['nearestAway',['mul','one','inverse']],/unscaled input/],
    [e=>e.code=['nearestAway',['unknown','lane','inverse']],/unknown activation arithmetic/]
  ]) {
    const sample=structuredClone(spec.equations[paired]);
    edit(sample);
    const {input,arithmetic,coefficients}=spec;
    const id=resolved.identity({input,arithmetic,coefficients,equation:sample});
    assert.throws(()=>activationPrograms({...spec,equations:{[id]:sample}},
      {...resolved,packets:new Map([[id,sample]])},new Map([[id,layouts.get(paired)]]),kappa),diagnostic);
  }
  const a=structuredClone(compiled.units);
  const members=Object.entries(resolved.binding).filter(([,method])=>
    resolved.domain.consumers[method].packet===grouped);
  a.get(resolved.domain.wire[members[0][0]]).lanes++;
  assert.throws(()=>contractions(execution.contractions,resolved,a,compiled.integer.outputs),/incompatible packet consumers/);
  // Consumer spelling never supplies a numerical instruction.
  const renamed=structuredClone(projection);
  const programs={};
  for(const [tag,name] of Object.entries(renamed.binding)) {
    const fresh='Alias'+renamed.domain.wire[tag];
    renamed.binding[tag]=fresh;
    renamed.domain.consumers[fresh]=renamed.domain.consumers[name];
    delete renamed.domain.consumers[name];
    programs[fresh]=resolved.programs[name];
  }
  assert.equal(lowerProjection(renamed,{...resolved,...renamed,programs}),lowerProjection(projection,resolved));
  console.log('Verified typed packet domains, grants, closure and shared executable views');
}
