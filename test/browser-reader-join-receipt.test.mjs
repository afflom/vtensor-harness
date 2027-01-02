import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {installed,application} from "../tools/reader-join/installed.mjs";
import {agreement} from '../tools/reader-join/verify.mjs';

test('replay the browser publication decision and refuse a changed dependency',async()=>{
  const read=file=>JSON.parse(readFileSync(file));
  const platform=await installed(read);
  const {readerJoin:r,diagnostic}=platform;
  const chat=read("prism/reader-join/pages.json");
  for(const change of [p=>p.deployment.selected='unknown',p=>p.deployment.cache.entries--,
    p=>p.receipt=p.deployment.address,p=>p.offline=false,p=>p.external++,p=>p.modelRequests++]){
    const changed=structuredClone(chat);
    change(changed);
    assert.throws(()=>application(platform,changed));
  }
  assert.equal(r.intervals.reference,diagnostic.result);
  for(const [phase,cost] of Object.entries(diagnostic.costs)){
    const {dispatch,gather}=cost.components;
    assert.equal(r.intervals.phases[phase].coveredUs,dispatch.MUL_MAT_ID+gather.MUL_MAT_ID);
  }
  assert.equal(r.eligible,!r.failed.length);
  assert.equal(r.selected,r.eligible?r.candidate:r.base);
  const evidence=['publication','witness','owner'].map(k=>read('prism/reader-join/'+k+'.json'));
  assert.deepEqual(agreement(...evidence),r.demand);
  for(const change of [
    ([p])=>p.layout=p.selection,
    ([p])=>p.primitives.wake=p.primitives.wait,
    ([p])=>p.program=p.owner,
    ([,s])=>s.teams.pop(),
    ([,s])=>s.publications--,
    ([,s])=>s.schedule=s.source,
    ([,,o])=>o.wasm=r.base
  ]){
    const changed=structuredClone(evidence);
    change(changed);
    assert.throws(()=>agreement(...changed));
  }
});
