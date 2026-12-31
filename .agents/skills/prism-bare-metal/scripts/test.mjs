import assert from 'node:assert/strict';
import {test} from 'node:test';
import {published,evidence} from './review.mjs';
import {execFileSync} from 'node:child_process';
import {exchange,comparison} from './challenge.mjs';
import {select} from '../../prism-host-performance/scripts/review.mjs';

const revision=published();
const {publicData}=evidence(revision);
const model=select('example-neon-high Neon High\nexample-neon-xhigh Neon Extra');
const initial={revision,decoder:publicData.decoder,stage:'review',answer:'example',model};

test('public comparison contains numeric measurements for each order',()=>{
  for(const order of Object.values(publicData.timings))for(const run of Object.values(order)){
    for(const value of Object.values(run))assert([value].flat().every(Number.isFinite));
    assert(!('scoreDigests' in run));
  }
});
test('refuse drift before contacting a peer',()=>{
  const submit=update=>exchange({...initial,...update},'assessment',revision,model);
  for(const key of ['answer','revision','model','decoder','stage'])assert.throws(()=>submit({[key]:''}));
  assert.throws(()=>exchange(initial,'',revision,model));
  assert.throws(()=>select('one-neon-high\ntwo-neon-high'));
  assert.throws(()=>select('only-neon-medium'));
});
test('keep the independent assessments attached through measured review',()=>{
  const {publicData:_,question,...challenge}=exchange(initial,'counterexample',revision,model);
  assert.equal(challenge.stage,'challenge');
  const final=exchange({...challenge,answer:'reply'},'measurement',revision,model);
  assert.equal(final.stage,'results');
  assert.equal(final.previous.assessment,'counterexample');
  assert.deepEqual(final.previous.previous,initial);
  assert.throws(()=>exchange({...final,answer:'done'},'repeated',revision,model));
});

test('bind measured review to both executable identities and both orders',()=>{
  const records=new Map();
  function load(name){
    if(!records.has(name))records.set(name,JSON.parse(execFileSync('git',['show',
      revision+':bare-metal/context/'+publicData.path+'/'+name+'.json'],{stdio:['ignore','pipe','inherit']})));
    return records.get(name);
  }
  const read=name=>execFileSync('git',['show',revision+':bare-metal/context/'+publicData.path+'/'+name],
    {stdio:['ignore','pipe','inherit'],encoding:'utf8'});
  const control={decoder:publicData.native.controlFirst.previous.decoder,firmware:publicData.predecessor};
  const pair=comparison(control,load,read);
  assert.deepEqual(pair.timings,publicData.timings);
  assert.throws(()=>comparison(publicData,load,read));
  assert.throws(()=>comparison({...control,firmware:publicData.firmware},load,read));
  assert.deepEqual(pair.native,publicData.native);
  assert.deepEqual(pair.commitments,publicData.commitments);
  assert.deepEqual(pair.commitments.receipts.map(c=>c.steps),pair.checkpoints);
  assert.equal(pair.commitments.scores.length,1+pair.timings.stream.previous.followingSeconds.length);
  assert.throws(()=>comparison(control,load,name=>read(name).replace('prediction 1 ','prediction 2 ')));
  for(const part of [...load('physical-flow').prior,load('physical-flow'),load('custody-flow')]){
    const step=part.checkpoint.steps.at(-1);
    const before=step.payloadKappa;
    step.payloadKappa=part.checkpoint.steps[0].payloadKappa;
    assert.throws(()=>comparison(control,load,read),/Inconsistent flow/);
    step.payloadKappa=before;
  }
  const custody=load('custody');
  custody.split.tight.free++;
  assert.throws(()=>comparison(control,load,read));
  custody.split.tight.free--;
  const proof=load('custody-flow').checkpoint;
  const origin=proof.steps.find(s=>s.id==='physical');
  const payload=origin.payloadKappa;
  origin.payloadKappa=proof.steps.at(-1).payloadKappa;
  assert.throws(()=>comparison(control,load,read));
  origin.payloadKappa=payload;
  const reverse=load('result')['stream-reverse'];
  reverse.candidate.scoreDigests.reverse();
  assert.throws(()=>comparison(control,load,read));
});
