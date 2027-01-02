import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify,exclusive} from '../tools/activation-join/review.mjs';

test('A complete release requires both numerical and user-visible evidence',async()=>{
  const {activationJoin:r}=await qualify(f=>JSON.parse(readFileSync(f)));
  assert.equal(r.eligible,Object.values(r.deficits).every(d=>d.length===0));
  assert.equal(r.selected===r.candidate,r.eligible);
  for(const row of r.observations){
    assert(row.sourceBytes>0&&row.routeMacs>0&&row.runtimePeakBytes>0);
    assert.equal(row.operandPins,row.operandDrains);
    assert(row.poolPeakBytes<=row.poolCapacityBytes);
    assert.equal(row.siblingIssuedBytes,row.siblingJoinedBytes+row.siblingWithdrawnBytes);
  }
  for(const task of new Set(r.observations.map(o=>o.task))){
    const runs=r.observations.filter(o=>o.task===task);
    assert.equal(new Set(runs.map(r=>r.joint+r.preflight)).size,1);
    assert.equal(new Set(runs.map(r=>r.loaderBytes)).size,1);
    assert.equal(new Set(runs.map(r=>r.routeMacs)).size,1);
  }
});

test('Exclusive service is conserved and cannot borrow time from another lane',()=>{
  const row={task:'stream',wallMs:18,mountMs:2,verifyMs:1,loadMs:3,readyMs:8,elapsedMs:9,firstMs:7};
  const receipt=exclusive(row);
  assert.deepEqual(receipt.exclusiveUs,{wall:1000,ready:2000,mount:2000,verify:1000,load:3000,elapsed:2000,first:7000});
  assert.deepEqual(exclusive({...row,counters:{transportWaitMicros:19000}}),receipt);
  assert.throws(()=>exclusive({...row,readyMs:5}),/Overlapping/);
  assert.throws(()=>exclusive({...row,firstMs:10}),/Overlapping/);
  assert.throws(()=>exclusive({...row,firstMs:undefined}),/Invalid clock/);
});
