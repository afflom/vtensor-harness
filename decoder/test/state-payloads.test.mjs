import {test} from 'node:test';
import assert from 'node:assert/strict';
import {causalResidency,statePayloads} from '../src/prism/state-payloads.mjs';
import model from '../prism/trunk.json' with {type:'json'};
import text from '../prism/semantic-trunk.json' with {type:'json'};
import restart from '../prism/semantic-restart.json' with {type:'json'};
import combined from '../prism/shared-provider.json' with {type:'json'};

test('different views pay once for the complete backing and compete with releasable work',()=>{
  const row=new Float32Array(7);
  const pool=causalResidency(row.byteLength),ledger=statePayloads(pool);
  let retired=false;
  const work=pool.claim(row.byteLength,()=>({write:0,restore:null}),()=>{retired=true;});
  pool.unpin(work);
  const a=ledger.frame(),b=ledger.frame();
  a.hold({key:row.subarray(0,1)});
  assert.ok(retired);
  b.hold({value:row.subarray(2)});
  assert.equal(ledger.stats().acquired,row.byteLength);
  assert.equal(pool.stats().poolLiveBytes,row.byteLength);
  pool.unlock();
  assert.throws(()=>pool.makeRoom(1),/residency/);
  a.release();
  assert.equal(ledger.live,row.byteLength);
  b.release();
  assert.equal(ledger.stats().retired,row.byteLength);
  assert.equal(pool.stats().poolLiveBytes,0);
});

test('a new edge stops at a live subtree and final release is independent of stack depth',()=>{
  const shared=Float32Array.of(1);
  const pool=causalResidency(shared.byteLength),ledger=statePayloads(pool);
  let prior=null;
  for(let i=0;i<20000;i++)prior={previous:prior,row:shared};
  const root=ledger.frame();
  root.hold(prior);
  const {visited}=ledger.stats();
  const branch=ledger.frame();
  branch.hold({previous:prior,row:shared});
  assert.equal(ledger.stats().visited,visited+1);
  root.release();
  assert.equal(ledger.live,shared.byteLength);
  branch.release();
  assert.equal(ledger.stats().nodes,0);
  assert.equal(ledger.live,0);
});

test('the actual Qwen graph charges KV, pooled keys, pending indices, token history and readout',()=>{
  const {layers,predictions,attention,embedding,recurrent,compression}=model.parameters;
  const {groups,d,idx}=attention;
  const bytes=Float32Array.BYTES_PER_ELEMENT;
  const units=Uint32Array.BYTES_PER_ELEMENT*(1+embedding.ngram*embedding.layers.length);
  const expected=text.steps.map((_,i)=>{
    const positions=i+1;
    let size=units;
    for(let stage=0;stage<layers-predictions;stage++)if(!recurrent[stage]){
      size+=2*groups*d*positions*Uint16Array.BYTES_PER_ELEMENT;
      const pool=compression[stage];
      if(pool)size+=Math.ceil(positions/pool)*idx*bytes;
    }
    return size;
  });
  assert.deepEqual(text.residency,expected);
  for(const {payloads} of [text,combined.rows,restart.before,...restart.resumes]){
    assert.equal(payloads.nodes+payloads.live,0);
    assert.equal(payloads.acquired,payloads.retired);
    assert.ok(payloads.peak>0&&payloads.peak<=payloads.acquired);
  }
  for(const step of combined.steps)assert.ok(step.payload>0&&step.payload<=step.live&&step.live<=step.grant);
});

test('an overlapping restore addresses each shared KV extent exactly once under the same lease',()=>{
  const trial=restart.overlap;
  const {first,second,separate,payloads}=trial;
  assert.equal(trial.products+trial.reads,0);
  assert.equal(first.successor.key,text.steps[text.tokens.length-1].successor);
  assert.equal(second.successor.key,text.steps[text.tokens.length].successor);
  assert.deepEqual(second.successor,separate.successor);
  const {layers,predictions,attention,recurrent}=model.parameters;
  const blocks=recurrent.slice(0,layers-predictions).filter(x=>!x).length;
  const visits=2*blocks*(first.successor.position+1);
  const bytes=visits*attention.groups*attention.d*Uint16Array.BYTES_PER_ELEMENT;
  assert.equal(payloads.borrowed,visits);
  assert.equal(payloads.avoided,bytes);
  assert.equal(second.costs.reusedBytes,bytes);
  assert.equal(separate.costs.readBytes-second.costs.readBytes,bytes);
  assert.equal(separate.costs.reads-second.costs.reads,visits);
  assert.equal(second.payload,separate.payload);
  assert.equal(second.live,first.live+separate.live-bytes);
  assert.equal(trial.remaining,separate.live);
  assert.equal(payloads.nodes+payloads.live,0);
});
