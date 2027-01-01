import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {advance} from '../tools/scope/edge.mjs';
import {verify} from '../tools/scope/verify.mjs';
import {stateEntries} from '../native/borrow/state.mjs';

const read=name=>JSON.parse(readFileSync('prism/'+name+'.json'));
const get=name=>read(name+'/emission').validation.prismModel.facets.desiredState;

test('a change of consumer preserves only the proven continuation coordinate',()=>{
  const prior=get('borrow'),next=get('scope');
  const {schedule}=next.execution;
  const {program,bindings,state}=schedule.borrow;
  const reader={image:next.runtime.native.providerSha256,backend:schedule.routed.backend};
  const args=[prior,reader,program,bindings,read('scope/index')];
  const replacement=advance(...args);
  assert.deepEqual(replacement.execution,next.execution);
  assert.deepEqual(replacement.runtime.native,next.runtime.native);
  assert.deepEqual(get('borrow'),prior);
  const manifest=[{path:state.path,kappa:reader.backend}];
  assert.deepEqual(stateEntries(manifest,schedule),[[state.path,prior.execution.schedule.borrow.state.representative]]);
  for(const alter of [
    ([p])=>p.execution.schedule.borrow.state.proof=state.proof,
    ([,r])=>r.backend=prior.execution.schedule.routed.backend,
    ([,r])=>r.image=prior.runtime.native.providerSha256,
    ([,,p])=>p.unverified=true,
    ([,,,b])=>b.runner.before=b.runner.after,
    ([,,,,i])=>i.cases.shift(),
    ([,,,,i])=>i.prior=i.current,
    ([,,,,i])=>i.cases[0].scores=state.proof
  ]){
    const changed=structuredClone(args);
    alter(changed);
    assert.throws(()=>advance(...changed),String(alter));
  }
});

test('the scoped key reader composes with Linux qualification and the previous provider',async()=>{
  assert(await verify('prism/scope'));
});

test('the peer review reports verified aggregate counts from this numerical release',async()=>{
  const {dependencyEvidence}=await import('../.agents/skills/prism-host-performance/scripts/review.mjs');
  const data=await dependencyEvidence('prism/scope/relations.json',p=>JSON.parse(readFileSync(p)));
  assert(data.projections.length);
  assert(!JSON.stringify(data).includes('blake3:'));
  for(const {totals} of data.projections)assert(totals.operandsReused>0);
});
