import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import test from 'node:test';
import {boundary} from '../tools/continuity-bound/evidence.mjs';
import {constraints,review} from '../tools/continuity-bound/verify.mjs';

const root='prism/continuity-bound';
const read=file=>JSON.parse(readFileSync(file));
const result=read(root+'/decision.json');
const observed=read(root+'/candidate.json');
const owner=read(root+'/owner.json');

test('the public review binds both the original failed forecast and independently verified placement',async()=>{
  const {closedOnly}=await review(read);
  assert(closedOnly.errors.every(v=>v!==0));
  assert.deepEqual(closedOnly.model,result.model);
  assert(closedOnly.missing.length);
  assert.deepEqual(result.selected,owner.base);
  assert.notEqual(result.selected.workerSha256,owner.worker.workerSha256);
});

test('a confirmed output cannot substitute for temporal closure or ordered identities',()=>{
  const events=JSON.parse(gunzipSync(readFileSync('prism/debt/events.json.gz')));
  for(const change of [
    e=>e.groups--,e=>e.order=e.prefix,e=>e.first.firstVerifyBytes--,
    e=>e.total.withinReadBytes++,e=>e.first.withinVisitCount++,
  ]){
    const evidence=structuredClone(observed);
    change(evidence);
    assert.throws(()=>boundary(events,evidence));
  }
});
test('reject relocation, missing reads, early retirement and mispriced competing claims',()=>{
  for(const change of [
    c=>c.poolReservedPeakBytes--,c=>c.poolPeakBytes--,c=>c.poolRetiredBytes++,
    c=>c.localBytes--,c=>c.operandDrains--,c=>c.proofJobs--,c=>c.routeMacs--,
  ]){
    const row=structuredClone(observed.row);
    change(row.counters);
    assert.throws(()=>constraints(row,result.model,owner));
  }
});
