import test from 'node:test';
import assert from 'node:assert/strict';
import {verify,experiment} from '../tools/view-owner/verify.mjs';
import {partition} from '../tools/view-owner/observe.mjs';
import expected from '../prism/view-owner/selection.json' with {type:'json'};

const root='prism/view-owner';
test('each real launch accounts independently for reads, placement and causal demand',()=>{
  const {selection,trials}=experiment(root);
  assert.deepEqual(selection,expected);
  for(const [name,runs] of Object.entries(trials)){
    for(const [i,r] of runs.entries()){
      const p=selection.ownership[name][i];
      assert.equal(p.ownerReadViews+p.peerReadViews,r.leafReads);
      assert.equal(p.ownerViewBytes+p.peerViewBytes,r.localBytes);
      assert.equal(p.restored+r.firstReadBytes,r.localBytes);
      assert.equal(p.peakTransport,r.transportPeakBytes);
      if(r.worker.workerSha256===selection.candidate){
        assert.throws(()=>partition({...r.pins,peerViews:r.pins.peerViews+1}));
      }
    }
  }
});
test('Console binds the actual projection owner, paired request clocks and selected Pages image',async()=>{
  assert(await verify(root,true));
});
