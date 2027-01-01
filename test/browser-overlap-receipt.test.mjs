import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {publicVerify} from '../tools/port-overlap/verify.mjs';
import {inspect,witness} from '../tools/port-overlap/observe.mjs';
import {validate} from '../tools/visit-price/receipt.mjs';
import {check} from '../tools/qualify-flows.mjs';
import baseline from '../prism/linear-use/lifecycle.json' with {type:'json'};

test('the sealed compiler reproduces the scheduling witness and rejects a changed service or edge',()=>{
  const dir='prism/port-overlap';
  assert(publicVerify(dir,true));
  assert(witness().length);
  const read=name=>JSON.parse(readFileSync(dir+'/'+name+'.json'));
  const graph=read('graph');
  const capacity=graph.steps.find(s=>s.id==='capacity');
  capacity.payloadKappa=graph.steps.find(s=>s.id==='dispatch').payloadKappa;
  assert.throws(()=>check(graph,read('equivalence')));
  capacity.requires=[];
  assert.throws(()=>validate(graph));
});
test('overlapping assignments are a subset of advance proofs and never count as additional bytes',()=>{
  const r=baseline.runs.prefill;
  const pins={...r.pins,overlapJobs:0,overlapBytes:0};
  const run=()=>inspect({...r,pins});
  const original=run();
  pins.overlapJobs=1;
  assert.throws(run);
  pins.overlapBytes=1;
  const shared=run();
  assert.deepEqual(original.views,shared.views);
  assert.deepEqual(original.bytes,shared.bytes);
  pins.overlapJobs=pins.concurrentProofJobs;
  assert.throws(run);
  pins.overlapJobs=1;
  pins.overlapBytes=pins.concurrentProofBytes;
  assert.throws(run);
  pins.overlapBytes=1;
  pins.joinedBytes--;
  assert.throws(run);
});

import {combined,validate as protocol} from '../tools/port-overlap/confirm.mjs';

test('confirmation requires independent launches and the complete timing decision',()=>{
  const run=(name,elapsedMs)=>({worker:{workerSha256:name},readyMs:1,elapsedMs,wallMs:elapsedMs+2});
  const a={task:[run('a',100),run('b',1)]};
  const b={task:[run('b',5),run('a',2)]};
  assert.throws(()=>combined(a,a,'b'),/Repeated launch/);
  const result=combined(a,b,'b');
  assert(result.observations.every(row=>row.control>row.candidate));
  assert.equal(result.promote,false);
  assert.equal(result.gate.eligible,false);
  assert.throws(()=>combined(a,{task:[{...b.task[0],workers:1},b.task[1]]},'b'));
});
test('confirmation cannot transmit an extra field, change its order or omit the commitment',()=>{
  const graph=JSON.parse(readFileSync('prism/port-overlap/protocol-graph.json'));
  assert.deepEqual(protocol(graph),graph);
  for(const alter of [g=>g.steps.pop(),g=>g.steps.reverse(),g=>g.data=[],g=>g.steps[0].measurements=[]]){
    const changed=structuredClone(graph);
    alter(changed);
    assert.throws(()=>protocol(changed));
  }
});
