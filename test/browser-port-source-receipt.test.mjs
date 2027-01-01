import assert from 'node:assert/strict';
import test from 'node:test';
import {experiment,accounting,evaluate} from '../tools/port-source/observe.mjs';
import {reconcile,intervals} from '../tools/port-source/check.mjs';
import {verify} from '../tools/port-source/verify.mjs';
import diagnostics from '../prism/port-source/history.json' with {type:'json'};
const root='prism/port-source';

test('source messages, reads and visits conserve independently on each measured image',()=>{
  const {rows,sample,selection}=experiment(root);
  for(const [name,launches] of Object.entries(rows)){
    for(const [i,row] of launches.entries()){
      const record=selection.handles[name][i];
      const physical=selection.records[name][i];
      assert.equal(record.bound+record.joined,row.pins.peerViews);
      assert.equal(record.readBytes,row.pins.peerViewBytes);
      assert.equal(physical.reads,row.localBytes);
      assert.equal(physical.columnMacs,row.pins.routeMacs);
      assert.equal(physical.peakRuntime,row.runtimePeakBytes);
      if(row.worker.workerSha256===selection.candidate){
        const p=row.pins;
        assert.throws(()=>accounting({...p,sourceJoins:p.sourceJoins+1}));
        assert.throws(()=>accounting({...p,sourceBinds:p.sourceBinds+1}));
      }
    }
    const repeated=launches.map(row=>launches.find(x=>x.worker.workerSha256===row.worker.workerSha256));
    assert.throws(()=>evaluate(sample,{...rows,[name]:repeated}),/Duplicate launch/);
  }
});
test('issuance observations distinguish first, consecutive and intervening demands',()=>{
  for(const row of diagnostics){
    const {costs}=row;
    const clock=intervals(row);
    assert.equal(clock.beforeLast+clock.tail,costs.allLeafUs);
    assert.deepEqual(intervals({...row,costs:{...costs,sourceFirstIssueUs:costs.sourceFirstIssueUs+1}}),clock);
    assert.throws(()=>intervals({...row,costs:{...costs,phaseGrantUs:Math.ceil(row.elapsedMs*1000)}}));
    reconcile(costs);
    for(const key of ['distinctBindings','revisitedBindings','sourceBinds','sourceJoins','peerViews'])
      assert.throws(()=>reconcile({...costs,[key]:costs[key]+1}));
  }
});
test('Console binds both measured programs, the diagnostic and the selected release',async()=>{
  assert(await verify(root,true));
});
