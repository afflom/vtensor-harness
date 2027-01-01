import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {coordinates} from '../native/borrow/lower.mjs';
import {activity,arithmetic,joins,verify} from '../tools/borrow/verify.mjs';

test('both packed coordinate maps cancel before the ordered float reduction',()=>{
  const source=readFileSync('native/packed.rs','utf8');
  const {encoded,ranks,inverse,publish}=coordinates(source);
  assert.deepEqual(encoded,ranks);
  assert.deepEqual(inverse.map(i=>encoded[i]),encoded.map((_,i)=>i));
  assert.equal(new Set(publish.map(String)).size,encoded.length);
  assert.throws(()=>coordinates(source.replace(/0b[01_]+(?=>\(_mm256_shuffle_epi8)/,'0b0')));
  assert.throws(()=>coordinates(source.replace('order[i] = (2 * i)','order[i] = (2 * i + 1)')));
});

test('the provider proof rejects omitted geometries and unverifiable reads',()=>{
  const log=readFileSync('prism/borrow/borrow.log','utf8');
  const {measurements}=arithmetic(log);
  const observations=JSON.parse(readFileSync('prism/borrow/joins.json'));
  joins(measurements,observations);
  observations[0].reductions--;
  assert.throws(()=>joins(measurements,observations));
  assert.throws(()=>arithmetic(log.trim().split('\n').slice(0,-1).join('\n')));
  const {teams}=JSON.parse(readFileSync('prism/borrow/result.json'));
  activity(teams);
  for(const mutate of [
    r=>r.projections.pop(),
    r=>r.projections[0].counts.operands++,
    r=>r.projections[0].counts.plans++,
    r=>r.projections[0].memory.peakPayloadBytes=r.projections[0].memory.grantBytes+1,
    r=>r.projections.forEach(p=>p.counts.operandsReused=0)
  ]){
    const data=structuredClone(teams);
    mutate(data.overlap[0]);
    assert.throws(()=>activity(data));
  }
});

test('Linux numerical implementation, consumer lifetimes and restarts share a verified graph',async()=>{
  assert(await verify('prism/borrow'));
});

test('state compatibility changes only the proved representation coordinate',async()=>{
  const {stateEntries}=await import('../native/borrow/state.mjs');
  const {stateEdge}=await import('../tools/borrow/state.mjs');
  const get=layer=>JSON.parse(readFileSync('prism/'+layer+'/emission.json')).validation.prismModel.facets.desiredState;
  const prior=get('dependencies'),current=get('borrow');
  const {schedule}=current.execution;
  const {state,...proof}=schedule.borrow;
  const {checked}=arithmetic(readFileSync('prism/borrow/borrow.log','utf8'));
  assert.deepEqual(stateEdge(prior,current,proof,checked),state);
  const manifest=[{path:state.path,kappa:state.consumer},{path:'host',kappa:'layout'}];
  const original=structuredClone(manifest);
  assert.deepEqual(stateEntries(manifest,schedule),[[state.path,prior.execution.schedule.routed.backend],['host','layout']]);
  assert.deepEqual(manifest,original);
  assert.throws(()=>stateEntries([],schedule));
  assert.throws(()=>stateEntries([...manifest,manifest[0]],schedule));
  assert.throws(()=>stateEntries([{path:state.path,kappa:state.representative}],schedule));
  assert.throws(()=>stateEdge(prior,current,proof,{}));
  const tampered=structuredClone(schedule);
  tampered.borrow.state.proof=state.consumer;
  assert.throws(()=>stateEntries(manifest,tampered));
  const incompatible=structuredClone(current);
  incompatible.execution.schedule.routed.reduction='changed';
  assert.throws(()=>stateEdge(prior,incompatible,proof,checked));
});

test('the performance review replays the emitting provider and shares only aggregate observations',async()=>{
  const {dependencyEvidence}=await import('../.agents/skills/prism-host-performance/scripts/review.mjs');
  const report=await dependencyEvidence('prism/borrow/relations.json',p=>JSON.parse(readFileSync(p)));
  assert(report.projections.length);
  assert(!JSON.stringify(report).includes('blake3:'));
  for(const {totals} of report.projections)assert(totals.operandsReused>0);
});
