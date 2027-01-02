import test from 'node:test';
import assert from 'node:assert/strict';
import {occupancy,endpoint} from '../prism/obligations/occupancy.mjs';
import {read} from '../tools/headers/verify.mjs';
import {price} from '../tools/occupancy/verify.mjs';
import {audit,history,settle} from '../tools/occupancy/settle.mjs';
import model from '../prism/qwen.json' with {type:'json'};
import prior from '../prism/linear-use/lifecycle.json' with {type:'json'};

const dir='prism/occupancy';
test('compiled occupancy frontier agrees with exhaustive shared-owner accounting',()=>{
  const cost=Function('return '+occupancy().source)();
  for(let available=2;available<=prior.activation.available*2;available++){
    for(let route=1;route<=model.geometry.expert_used_count*2;route++){
      for(let limit=2;limit<=available;limit++){
        const widths=Array.from({length:limit-1},(_,i)=>i+2);
        const excess=n=>Math.max(0,n+Math.min(route,n)-1-available);
        const oracle=widths.toSorted((a,b)=>excess(a)-excess(b)||b-a)[0];
        assert.equal(endpoint(cost,available,route,limit),oracle);
        assert.equal(cost(limit,route,1,available)[3],excess(limit));
      }
    }
  }
  for(const inputs of [[1,1,1],[3,0,2],[4,2,5],[2,2,1.5],[Infinity,1,2]])
    assert.throws(()=>endpoint(cost,...inputs));
});
test('faster activation cannot purchase a slower submitted answer',()=>{
  const block=(reverse,slow)=>['control','candidate','candidate','control'].map(a=>{
    const arm=reverse?(a==='control'?'candidate':'control'):a;
    const factor=arm==='control'?1:0.5;
    const multiplier=arm==='candidate'&&slow?2:factor;
    const chat={appMs:factor,activationMs:30*factor,signatureMs:multiplier,completionMs:2*multiplier};
    return {arm,chat,wallMs:chat.activationMs+chat.appMs+chat.completionMs+1};
  });
  assert.equal(price(block(false,false),block(true,false)).selected,'candidate');
  const slower=price(block(false,true),block(true,true));
  assert(slower.combined.price.less);
  assert.equal(slower.selected,'control');
  assert(slower.gate.missing.some(([,workload])=>workload==='submitted'));
});
test('the grant, execution identity, routed arithmetic and causal history are independently binding',()=>{
  const row=read(dir,'candidate-prefill'),binding=read(dir,'binding');
  const check=r=>audit(r,'candidate','prefill',binding);
  check(row);
  assert.throws(()=>check({...row,provider:read(dir,'control-prefill').provider}));
  assert.throws(()=>check({...row,workers:row.workers+1}));
  for(const key of ['proofLanes','operandDrains','proofTransfers','routeMacs','transportColumns']){
    assert.throws(()=>check({...row,counters:{...row.counters,[key]:row.counters[key]+1}}));
  }
  const runs=read(dir,'candidate-lifecycle');
  history(runs);
  runs.repeat.sourceBytes++;
  assert.throws(()=>history(runs));
});
test('replay the browser grant decision and its independent streamed projection',async()=>{
  assert.match(await settle(dir),/^blake3:/);
});
