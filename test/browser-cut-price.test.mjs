import test from 'node:test';
import assert from 'node:assert/strict';
import {cuts} from '../prism/obligations/cuts.mjs';
import {alternatives,derive,dispatch,prices} from '../tools/cut-price/lower.mjs';
import {expression,grant} from '../tools/cut-price/grant.mjs';
import {evaluator} from '../prism/obligations/evaluate.mjs';
import {plan} from '../tools/critical/lower.mjs';
import {frontier} from '../src/prism/route-frontier.mjs';

const difference=(xs,ys)=>xs.filter(i=>!ys.includes(i));
test('Prism advance sets coincide with independent prerequisite closure',()=>{
  const {steps}=plan.manifest;
  const expected=[];
  for(let subset=0;subset<2**steps.length;subset++){
    const ids=steps.filter(s=>subset&(1<<s.step)).map(s=>s.step);
    if(!ids.includes(0)||ids.some(i=>i&&steps[i].args.some(a=>!ids.includes(a.step))))continue;
    if(ids.some(i=>steps[i].bound.length))continue;
    expected.push(ids.slice(1));
  }
  assert.deepEqual(alternatives.map(c=>c.advance).reverse(),expected);
  for(const c of alternatives){
    assert.deepEqual(c.remaining,difference(steps.map(s=>s.step),[0,...c.advance]));
    assert(c.remaining.includes(plan.manifest.roots[0].step));
  }
  const changed=structuredClone(plan);
  changed.manifest.steps.at(-1).args.pop();
  assert.throws(()=>derive(undefined,changed));
});
test('independent producers commute, downstream effects and external ports remain closed',()=>{
  const steps=[[],[0],[0],[1,2]].map((args,step)=>({step,args:args.map(step=>({step}))}));
  steps.push({step:4,args:[{slot:0}]});
  const grants=new Set([1,2,3,4]);
  assert.deepEqual(cuts({steps},[0],grants,difference).map(c=>c.advance),[[],[1],[2],[1,2],[1,2,3]]);
  assert.throws(()=>cuts({steps},[9],grants,difference));
  steps[1].args=[{step:2}];
  assert.throws(()=>cuts({steps},[0],grants,difference));
});
test('active grants bound the generated concurrency expression',()=>{
  const compiled=Function('proofs','idle','sibling','spare','return '+expression());
  const run=evaluator(grant,{allowance:(cross,spare,idle)=>cross?spare:idle,intersection:Math.min});
  for(const cross of [true,false])for(const needed of [0,1,3])for(const idle of [0,1,4])for(const spare of [0,1,2]){
    const args=[needed,idle,cross,spare];
    const expected=Math.min(needed,idle,cross?spare:Infinity);
    assert.equal(compiled(...args),expected);
    assert.deepEqual(run(...args),[expected]);
  }
});
const {joinCosts}=await import('data:text/javascript,'+encodeURIComponent(prices()));
test('only completed observations price equivalent work across request boundaries',()=>{
  const stats={pricedJoins:0,proveJoins:0,inlineJoins:0,readJoins:0,readMicros:0,proveMicros:0,inlineMicros:0};
  let time=0;
  const owner=joinCosts(stats,()=>time);
  const input={source:{},stride:3,offsets:[0,3],proofs:2,lanes:1,shape:['2,1']};
  const choose=(change={})=>owner.choose({...input,...change,start:time});
  assert.equal(choose(),'prove');
  owner.join({},input.offsets,3);
  assert.equal(choose(),'prove');
  owner.abandon();
  for(const [name,ms] of [['prove',11],['read',7],['inline',9],['read',20],['inline',1]]){
    assert.equal(choose(),name);
    time+=ms;
    owner.join(input.source,input.offsets,3);
  }
  assert.equal(stats.pricedJoins,2);
  assert.equal(stats.readMicros+stats.proveMicros+stats.inlineMicros,time*1000);
  assert.equal(choose({shape:['1,2']}),'prove');
  owner.abandon();
  assert.equal(choose({lanes:0}),'read');
  owner.abandon();
  assert.equal(choose({proofs:0}),'read');
});
test('worker shares an authorized read across aliases and drains a failed proof',async()=>{
  const start=dispatch().indexOf('export function transport');
  const transport=Function('joinCosts','frontier',dispatch().slice(start).replace('export function','return function'))(joinCosts,frontier);
  const source={length:3,start:0,source:new Blob(['abb']),retention:2,capacity:2,spare:0,proofs:new Map()};
  const team={available:()=>1,prepare:async()=>{throw Error('refused proof');}};
  const t=transport(()=>({prepare:true}),()=>1);
  t.extend(source,[1,1,1],[0],1,new Map(),team);
  assert.equal(t.pending,1);
  assert.equal(t.stats.issuedBytes,1);
  assert.equal(t.match(source,new Map([[1,{relative:1}]])),true);
  await assert.rejects(t.consume(source,1,{relative:1},1,team),/refused proof/);
  assert.equal(t.pending,0);
  await t.withdraw();
  assert.equal(t.stats.openedViews,1);
});

import {settlement} from '../tools/cut-price/settlement.mjs';
test('settlement rejects an improvement attributable only to collecting missing prices',()=>{
  const clock={eligible:true};
  const records={fresh:[{candidate:false,completed:4,priced:4},{candidate:true,completed:2,priced:0}]};
  assert.deepEqual(settlement(clock,records).missing,['priced/fresh']);
  records.fresh[1].priced=1;
  assert(settlement(clock,records).eligible);
  assert.deepEqual(settlement({eligible:false},records).missing,['latency']);
  records.fresh[1].priced=3;
  assert.throws(()=>settlement(clock,records));
});
