import test from 'node:test';
import assert from 'node:assert/strict';
import {verify,experiment} from '../tools/settle/verify.mjs';
import {partition} from '../tools/settle/observe.mjs';
import {select} from '../tools/settle/confirm.mjs';
import expected from '../prism/settle/selection.json' with {type:'json'};
const root='prism/settle';

test('disjoint proof phases conserve work on fresh inputs across real launches',()=>{
  const {selection,trials,sample}=experiment(root);
  assert.deepEqual(selection,expected);
  assert.equal(selection.promote,selection.independent.promote&&selection.combined.promote);
  assert.throws(()=>select(sample,trials.original,trials.original),/Repeated launch/);
  for(const [rows,block] of [[trials.original,selection.initial],[trials.confirmation,selection.independent]]){
    for(const [name,runs] of Object.entries(rows)){
      for(const [i,r] of runs.entries()){
        const p=block.ownership[name][i];
        assert.equal(p.restored+r.firstReadBytes,r.localBytes);
        assert.equal(p.peakTransport,r.transportPeakBytes);
        if(r.worker.workerSha256!==selection.candidate)continue;
        assert.equal(p.views.owner+p.views.early+p.views.late,r.leafReads);
        assert.equal(p.bytes.owner+p.bytes.early+p.bytes.late,r.localBytes);
        for(const k of ['demandProofJobs','demandProofBytes','peerViews','peerViewBytes'])
          assert.throws(()=>partition({...r.pins,[k]:r.pins[k]+1}));
      }
    }
  }
});
test('Console binds actual port admission, joined demand, clocks and selected Pages worker',async()=>{
  assert(await verify(root,true));
});

test('the prior release still resolves to its actual verified Pages assets',async()=>{
  const {execFileSync}=await import('node:child_process');
  const {createHash}=await import('node:crypto');
  const {default:assets}=await import('../prism/settle/assets.json',{with:{type:'json'}});
  const {default:prior}=await import('../prism/joins/site.json',{with:{type:'json'}});
  const {embeddedWorker}=await import('../tools/ready/verify.mjs');
  const sha=value=>createHash('sha256').update(value).digest('hex');
  const scripts=[];
  assert.deepEqual(Object.keys(assets).sort(),Object.keys(prior).sort());
  for(const [file,blob] of Object.entries(assets)){
    assert.match(blob,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
    const size=Number(execFileSync('git',['cat-file','-s',blob]));
    const bytes=execFileSync('git',['cat-file','blob',blob],{maxBuffer:size});
    assert.equal(bytes.length,size);
    assert.equal(sha(bytes),prior[file]);
    if(file.endsWith('.js'))scripts.push(bytes.toString());
  }
  assert.equal(sha(embeddedWorker(scripts)),expected.control);
});
