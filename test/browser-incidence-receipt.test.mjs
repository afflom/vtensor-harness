import test from 'node:test';
import assert from 'node:assert/strict';
import {read,resolve} from '../tools/incidence/compile.mjs';
import {inspect,domain} from '../tools/incidence/price.mjs';
import {replay,requirements} from '../tools/incidence/verify.mjs';

const dir='prism/incidence';
test('Prism verifies the ordered catalog, every launch and outstanding live obligations',()=>{
  assert(replay(dir));
  const {missing}=requirements({gate:{eligible:true},withinRecordedSlack:true});
  assert(missing.includes('live simultaneous authority'));
  assert(missing.includes('exclusive destination grant'));
  assert(missing.includes('ordered numerical consumers'));
  assert(missing.includes('complete request comparison'));
});

test('an invalid source correspondence, unproved restoration or wrong accounting is refused',()=>{
  const map=read(dir,'map'),trace=read(dir,'trace'),stream=read(dir,'stream');
  const altered=structuredClone(map);
  altered.rows[0].pitch=0;
  assert.throws(()=>resolve(trace,altered,stream));
  const changed=structuredClone(trace);
  changed.rows[0][0][1]='read';
  assert.throws(()=>resolve(changed,map,stream));
  trace.counts.localBytes--;
  assert.throws(()=>resolve(trace,map,stream));
});

test('performance evidence binds the calibrated scope and every proof and destination',()=>{
  const data=domain(dir);
  const trial=read(dir,'initial-0');
  for(const mutate of [
    r=>r.stats.peak--,r=>r.stats.bytes--,r=>r.stats.prepared--,r=>r.stats.visits++,
    r=>r.stats.proofBytes--,r=>r.stats.checks++,r=>r.stats.copied--,r=>r.order=r.plan,
    r=>r.stats.firstMs=r.elapsedMs+1,r=>r.arm='family'
  ]){
    const row=structuredClone(trial);
    mutate(row);
    assert.throws(()=>inspect(data,[row],[trial.arm]));
  }
  assert.throws(()=>inspect(data,[trial,trial],[trial.arm,trial.arm]));
});
