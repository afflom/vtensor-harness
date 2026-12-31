import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {barriers,verify} from '../tools/overlap/verify.mjs';
import {validate} from '../tools/cohort/verify.mjs';
import {consumers} from '../.agents/skills/prism-host-performance/scripts/review.mjs';

const dir='prism/overlap';
const read=key=>JSON.parse(readFileSync(dir+'/'+key+'.json'));

test('publication ordering, successful restart and independent numerical delivery bind the same release',async()=>{
  await verify(dir);
  const sample=read('branches');
  assert.equal(sample.root.visible,String(5+2));
  assert.deepEqual(sample.joined.map(row=>row.visible),[String(2+6),String(1+2)]);
  assert.equal(validate(sample,read('result').build),sample.root.fresh*sample.parallel);
});
test('every publication barrier is independently required',()=>{
  const sample=read('barriers');
  const edges=barriers(sample);
  for(const [id,dependencies] of Object.entries(edges))for(const predecessor of dependencies){
    const events=sample.events.filter(event=>event!==id);
    events.splice(events.indexOf(predecessor),0,id);
    assert.throws(()=>barriers({...sample,events}));
  }
  for(const key of ['publishers','writes','receipts'])assert.throws(()=>barriers({...sample,[key]:sample[key]+1}));
});
test('peer review of a browser-only publication exposes measured work without samples or identities',()=>{
  const trials=JSON.parse(readFileSync('prism/successors/trials.json'));
  const summary=consumers(trials);
  assert.equal(summary[0][1].consumers[2].prefill,0);
  assert.doesNotMatch(JSON.stringify(summary),/scores|providerKappa|blake3|host|prompt/);
  trials.coding[1].rows[0].scores[0][0]++;
  assert.throws(()=>consumers(trials));
});

import {upgrade} from '../tools/overlap/verify.mjs';
test('service restart needs the actual executable change, same authority, complete cut and matching follow-up scores',()=>{
  const {build}=read('result');
  for(const mutate of [
    r=>r.first.modelKappa=build.modelKappa,
    r=>r.stream.saved.owner=r.saved.root,
    r=>r.stream.saved.binding=r.saved.owner,
    r=>r.stream.saved.positions--,
    r=>r.next.cached=0,
    r=>r.next.scores=r.stream.next.scores=r.first.scores,
    r=>r.first.scores=r.stream.first.scores,
    r=>r.stream.first.terminal=''
  ]){
    const sample=read('upgrade');
    mutate(sample);
    assert.throws(()=>upgrade(sample,build));
  }
});

import {branches} from '../.agents/skills/prism-host-performance/scripts/review.mjs';
test('Linux review separates simultaneous work and serial controls and discloses only measured counters',()=>{
  const {build}=read('result'),sample=read('branches');
  const summary=branches(sample,build,validate);
  assert.equal(summary.avoided,sample.root.fresh*sample.parallel);
  assert.equal(summary.serial[0].cached,0);
  assert.doesNotMatch(JSON.stringify(summary),/visible|score|input|blake3/);
  sample.joined[0].visible='wrong';
  assert.throws(()=>branches(sample,build,validate));
});
