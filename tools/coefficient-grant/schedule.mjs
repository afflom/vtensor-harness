// Each codec has a disjoint prepared representation. Price a complete
// traversal of each disclosed shape in both orders, on its own clock.
// The chosen composition still needs the independent whole-request gate.
import assert from 'node:assert/strict';
import {compileGate} from '../column-domain/resolve.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {derive} from './lower.mjs';

export function resolve(group,block){
  const evidence=rows=>rows.records.map(({times,...key})=>key);
  assert.deepEqual(evidence(group),evidence(block));
  assert.deepEqual(group.modules[0],block.modules[0]);
  const charges=[],order={};
  for(const {name,encoding} of derive().families){
    const measure=rows=>{
      const selected=rows.records.filter(r=>r.suffix===name);
      assert(selected.length);
      const amount=arm=>selected.reduce((t,{times})=>t+times[arm].reduce((a,b)=>a+b,0)/times[arm].length,0);
      return {shapes:selected.length,baseline:amount(0),execution:amount(1)};
    };
    const prices={group:measure(group),block:measure(block)};
    const [first,second]=Object.keys(prices).sort((a,b)=>prices[a].execution-prices[b].execution);
    const compare={schedule:[{workload:name,clock:'rowMs',pairs:prices[first].shapes,
      control:prices[second].execution,candidate:prices[first].execution}]};
    const decision=compileGate(compare)(compare);
    assert(decision.eligible,'Unresolved timing tie');
    order[encoding]=first;
    charges.push({name,prices,decision});
  }
  const distinct=new Set(Object.values(order));
  return {charges,order:distinct.size===1?[...distinct][0]:order,
    observations:[identity(group),identity(block)]};
}
if(import.meta.main){
  const {readFileSync}=await import('node:fs');
  const read=name=>JSON.parse(readFileSync(process.argv[2]+'/'+name+'-rows.json'));
  console.log(JSON.stringify(resolve(read('group'),read('block')),null,2));
}
