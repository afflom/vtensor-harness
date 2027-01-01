import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {physicalFrame} from './physical-frame.mjs';
const source=JSON.parse(readFileSync(process.argv[2]));
const {platform}=JSON.parse(readFileSync('checks/provider.json'));
const base=physicalFrame(source,platform);
for(const mutate of [
  s=>s.package.order.reverse(),
  s=>s.package.layout[0][2]++,
  s=>s.package.members.firmware.sha256=s.package.members.identity.sha256,
  s=>s.directory.address=0,
  s=>s.package.uses[s.package.root].pop()
]){
  const trial=structuredClone(source);
  mutate(trial.summary);
  assert.throws(()=>physicalFrame(trial,platform));
}
const changes=(a,b,op)=>a.graph.steps.filter(step=>step.operation===op&&
  !b.graph.steps.some(next=>next.key===step.key)).length;
const other=physicalFrame(source,{revoked:platform});
assert.notEqual(base.boundary,other.boundary);
for(const [i,link] of other.artifacts.entries()) {
  assert.equal(link.realization,base.artifacts[i].realization);
  assert.notEqual(link.evidence,base.artifacts[i].evidence);
}
const ordered=structuredClone(source);
const region=ordered.programs.provider.regions.find(r=>r.retirements.length);
region.retirements[0][4]=[];
const withoutEvent=physicalFrame(ordered,platform);
assert.notEqual(withoutEvent.boundary,base.boundary);
assert.equal(changes(withoutEvent,base,'verify'),1);
assert.equal(changes(withoutEvent,base,'transfer'),0);
for(const [i,a] of withoutEvent.artifacts.entries()) {
  assert.equal(a.realization,base.artifacts[i].realization);
  assert.equal(a.evidence===base.artifacts[i].evidence,a.workload!=='provider');
}
const update=structuredClone(source);
const owner=update.programs.provider;
owner.regions[0].continuity.conditions.push(['counterexample']);
const changed=physicalFrame(update,platform);
for(const [i,a] of changed.artifacts.entries()) {
  const b=base.artifacts[i];
  assert.equal(a.realization,b.realization);
  assert.equal(a.evidence===b.evidence,a.workload!=='provider');
}
assert.equal(changes(changed,base,'verify'),1);
assert.equal(changes(changed,base,'transfer'),0);
const substituted=structuredClone(source);
substituted.programs.provider.finite.abi.inputs.reverse();
const altered=physicalFrame(substituted,platform);
assert.notEqual(altered.boundary,base.boundary);
assert.equal(changes(altered,base,'reconcile'),1);
assert.equal(changes(altered,base,'transfer'),0);
for(const [i,a] of altered.artifacts.entries()) {
  assert.equal(a.realization,base.artifacts[i].realization);
  assert.equal(a.evidence===base.artifacts[i].evidence,a.workload!=='provider');
}
const missing=structuredClone(source);
missing.programs.provider.realization.sections.length=0;
assert.throws(()=>physicalFrame(missing,platform));
const forged=structuredClone(source);
forged.summary.complete=!forged.summary.complete;
assert.throws(()=>physicalFrame(forged,platform));
const phantom=structuredClone(source);
const image=phantom.programs.provider;
const layout=image.realization;
const segment=[layout.limit,layout.stack,'RE',layout.stack,'0'.repeat(image.image.length)];
layout.limit+=layout.stack;
image.mappings.push(segment);
layout.segments.push([...segment,['.phantom']]);
assert.throws(()=>physicalFrame(phantom,platform));
const disallowed=structuredClone(source);
disallowed.programs.provider.realization.segments[0][2]='RW';
disallowed.programs.provider.mappings[0][2]='RW';
assert.throws(()=>physicalFrame(disallowed,platform));
console.log('Linked frame',base.boundary,base.graph.steps.length,'distinct dependencies. Verified local invalidation and required mappings.');
