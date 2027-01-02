import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify,competing} from '../tools/publication-cut/review.mjs';
const {partition}=await import('../tools/publication-cut/price.mjs');
const read=f=>JSON.parse(readFileSync(f));

test('The verified diagnostic covers all ordered leaves and has no deployment authority',async()=>{
  const {publicationCut:{intervals,observations,selected,diagnostic}}=await qualify(read);
  assert.notEqual(selected.workerSha256,diagnostic.workerSha256);
  assert.deepEqual(Object.keys(intervals),['prefill','first','remaining']);
  for(const item of observations){
    assert.equal(item.operandPins,item.operandDrains);
    assert(item.poolPeakBytes<=item.poolCapacityBytes);
  }
  for(const phase of Object.values(intervals)){
    assert.equal(phase.outsideUs+phase.spanUs,phase.totalUs);
    for(const cut of Object.values(phase.overlapUs)){
      assert.equal(cut.concurrent+cut.left+cut.right,phase.spanUs);
    }
  }
});

test('First text must preserve every receipt and its numerical and physical dimensions',()=>{
  const row=read('prism/publication-cut/stream.json');
  const {first,remaining}=partition(row);
  assert.equal(first.localBytes+remaining.localBytes,row.counters.localBytes);
  assert.equal(first.routeMacs+remaining.routeMacs,row.counters.routeMacs);
  assert.equal(first.poolRetiredBytes+remaining.poolRetiredBytes,row.counters.poolRetiredBytes);
  assert.equal(first.rankDisplacedBytes+remaining.rankDisplacedBytes,row.counters.rankDisplacedBytes);
  for(const field of ['cut_pending_jobs','cut_computed_bytes','joinedBytes','cut_span_us','cut_peerYes_us']){
    const bad=structuredClone(row);
    bad.atFirst[field]=bad.counters[field]+1;
    assert.throws(()=>partition(bad));
  }
  assert.throws(()=>competing({spanUs:8,exposure:{bothYes:5,bothNo:4}}));
});
