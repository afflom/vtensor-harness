import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {verify,audit,price} from '../tools/proof-owner/verify.mjs';
const root='prism/proof-owner';
const read=path=>JSON.parse(readFileSync(root+'/'+path+'.json'));

test('Console binds proof assignment, workspace readiness and complete browser outcomes',async()=>{
  assert.equal(await verify(root),read('equivalence').checkpoint.checkpointKappa);
});

test('address, arithmetic, verification, transport and pinning evidence cannot be exchanged',()=>{
  for(const variant of ['residual','physical']){
    const owner=read(variant+'/owner');
    const run=read(variant+'/forward-candidate-prefill');
    const check=r=>audit(r,'candidate','prefill',owner);
    assert.doesNotThrow(()=>check(run));
    for(const field of ['proofJobs','routeMacs','operandDrains','peerViews','localUniqueBytes','proofReturns']){
      const counters={...run.counters,[field]:run.counters[field]+1};
      assert.throws(()=>check({...run,counters}));
    }
    assert.throws(()=>check({...run,sourceBytes:run.sourceBytes-1}));
    assert.throws(()=>check({...run,scores:[]}));
    assert.throws(()=>check({...run,counters:{...run.counters,poolCapacityBytes:run.counters.poolPeakBytes-1}}));
    assert.throws(()=>check({...run,binding:read(variant+'/forward-control-prefill').binding}));
  }
});

test('a first-response regression cannot be bought with a faster tail',()=>{
  const workload=(arm,task)=>({arm,task,readyMs:3,
    elapsedMs:arm==='candidate'?5:7,wallMs:arm==='candidate'?9:11,
    firstMs:arm==='candidate'?3:2});
  const forward=['stream','prefill'].flatMap(task=>['control','candidate'].map(a=>workload(a,task)));
  const reverse=forward.toReversed();
  const gate=()=>price({forward,reverse}).gate;
  assert.equal(gate().eligible,false);
  assert(gate().missing.some(([,,clock])=>clock==='firstMs'));
  forward.find(r=>r.task==='stream'&&r.arm==='candidate').firstMs=1;
  assert.equal(gate().eligible,true);
});
