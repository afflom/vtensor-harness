import assert from 'node:assert/strict';
import test from 'node:test';
import {identity} from '../../src/prism/intent.mjs';
import {bindDemand,demand,residence} from './demand.mjs';

// A calibration product and two independent readouts, with no
// contraction-specific ports, geometry, model names or dispatch classes.
function sensors(){
  const law=(inputs,output,operation)=>({inputs,output,law:identity({operation,precision:'i64',overflow:'checked'})});
  return {
    axes:['instrument','sample','channel'],
    sources:[
      ['offset','i64','immutable',['instrument','sample']],
      ['value','i64','immutable',['channel','sample']],
      ['acc','i64','state',['channel','instrument']],
      ['zero','i64','seed',['instrument','channel']]
    ],
    instructions:{
      bias:law(['i64'],'i64','negate'),adjust:law(['i64','i64','i64'],'i64','subtractThenAdd'),
      sum:{...law(['i64','i64'],'i64','inOrder'),reduce:true},
      sign:law(['i64'],'flag','negative')
    },
    nodes:{bias:['bias','offset'],again:['bias','offset'],correct:['adjust','value','bias','acc'],
      total:['sum',['sample'],'zero','correct'],flag:['sign','total'],other:['sign','again']},
    observations:[['total','i64',['instrument','channel']],['flag','flag',['channel','instrument']],
      ['other','flag',['instrument','sample']]]
  };
}
test('one shared expression, separate observations and physical scopes',()=>{
  const a=sensors(),g=demand(a);
  assert.equal(g.manifest.steps.length,Object.keys(a.nodes).length-1);
  assert.deepEqual(g.manifest.release.at(-1),[0]);
  const p=residence(g,[0]);
  assert.deepEqual(p.carriers[0].ordered,[1]);
  assert.deepEqual(p.carriers[0].private,[2]);
  assert.deepEqual(p.operands.map(x=>x.sharedOver),[[2],[0]]);
  assert.deepEqual(p.scopes.map(x=>x.borrow),[[1],[0]]);
  assert.throws(()=>residence(g,[1]),/Ordered/);
  assert.throws(()=>residence(g,[2]),/Aliased/);
  const b=JSON.parse(JSON.stringify(a).replaceAll('"sample"','"time"').replaceAll('"correct"','"new"'));
  b.nodes=Object.fromEntries(Object.entries(b.nodes).reverse());
  assert.deepEqual(demand(b),g);
  [b.nodes.new[1],b.nodes.new[2]]=[b.nodes.new[2],b.nodes.new[1]];
  assert.notEqual(demand(b).key,g.key);
  const swapped=demand(b).key;
  b.instructions.adjust.law=identity('other');
  assert.notEqual(demand(b).key,swapped);
});
test('ordered occurrences, one binding per immutable source, no shared authorization by implication',()=>{
  const s=sensors();
  s.nodes.correct=['adjust','value','value','acc'];
  delete s.nodes.bias;
  const g=demand(s),bound=[],id=identity('invocation');
  const r=bindDemand(g,id,slot=>{
    bound.push(slot);
    return {operand:identity(slot),authority:id,lease:id,representation:id};
  },({consumer,port})=>[identity({consumer,port})]);
  assert.deepEqual(bound,[1,0]);
  assert.equal(r.manifest.uses.length,3);
  assert.equal(r.manifest.views.length,2);
  assert.equal(new Set(r.manifest.uses.map(u=>u.permit)).size,3);
  assert.throws(()=>bindDemand(g,'unbound'));
  assert.throws(()=>residence(structuredClone(g),[0]));
  g.manifest.steps.pop();
  assert.throws(()=>residence(g,[0]));
});
test('unclosed and unowned numerical programs cannot be scheduled',()=>{
  for(const edit of [
    a=>a.nodes.flag=['sign','flag'],a=>a.nodes.unused=['bias','value'],
    a=>a.nodes.total[1]=['absent'],a=>a.sources[0][3].push('sample'),
    a=>a.nodes.flag=['sign','absent'],a=>a.observations[0][2].pop(),
    a=>a.instructions.adjust.law='unknown',a=>a.nodes.flag=['sign','correct'],
    a=>a.nodes.correct[1]='acc',a=>a.nodes.correct[1]='flag'
  ]){
    const s=sensors();edit(s);
    assert.throws(()=>residence(demand(s),[0]),String(edit));
  }
});

import {realize} from './demand.mjs';
test('an independent provider consumes the derived order and drains on interrupted delivery',()=>{
  const g=demand(sensors());
  const plan=residence(g,[0]);
  const live=[],events=[];
  const implementation={
    lend:(slot,axes,body)=>()=>{
      assert.deepEqual(axes,slot===0?[0]:[]);
      live.push(slot);
      events.push(['lend',slot]);
      try{return body();}
      finally{assert.equal(live.pop(),slot);events.push(['release',slot]);}
    },
    parallel:(axes,carriers,compute,deliver)=>()=>{
      assert.deepEqual(axes,[0]);
      assert.equal(carriers.length,1);
      events.push(['fork',...axes]);
      const values=compute();
      events.push(['join',...axes]);
      return deliver(values);
    },
    // This provider records the ordered operations at a coordinate.
    // The separate worker fixture exercises actual noncommutative arithmetic.
    evaluate:()=>()=>{
      assert.deepEqual(live,[1,0]);
      const names=g.manifest.steps.map(s=>s.op);
      const operations=g.manifest.schedule.flatMap(s=>s.steps.map(i=>names[i]));
      assert.deepEqual(operations,['bias','adjust','sum','sign','sign']);
      return operations;
    },
    publish:products=>v=>{
      assert.equal(products.length,g.manifest.roots.length);
      assert.deepEqual(events.at(-1),['join',0]);
      return v;
    }
  };
  assert.equal(realize(plan,implementation)().length,g.manifest.steps.length);
  assert.deepEqual(events.slice(-2),[['release',0],['release',1]]);
  assert.throws(()=>realize(plan,{...implementation,publish:()=>()=>{throw Error('closed');}})(),/closed/);
  assert.deepEqual(live,[]);
  assert.throws(()=>realize({...plan,scopes:plan.scopes.toReversed()},implementation));
});

test('two independent recurrences share the correction until its final numerical use',()=>{
  const spec=sensors();
  // Keep both an integrated value and a separate directional statistic.
  // The two reductions traverse the same samples with distinct ordered laws.
  spec.sources.push(['direction','i64','state',['instrument','channel']]);
  spec.instructions.change={...spec.instructions.adjust,law:identity('signed difference, checked i64')};
  spec.nodes.delta=['change','again','value','direction'];
  spec.nodes.integral=['sum',['sample'],'zero','delta'];
  spec.nodes.other=['sign','integral'];
  spec.observations[2][2]=['instrument','channel'];
  const g=demand(spec);
  const {steps,release,roots}=g.manifest;
  const index=op=>steps.find(s=>s.op===op).step;
  assert.equal(steps.filter(s=>s.op==='bias').length,1);
  assert.deepEqual(steps[index('change')].args[0],{step:index('bias')});
  assert.deepEqual(release[index('change')],[index('bias')]);
  assert.equal(steps.filter(s=>s.op==='sum').length,2);
  assert(roots.every(r=>!release.flat().includes(r.step)));
  for(const order of [[0,2],[2,0]]){
    const region=residence(g,order);
    assert.deepEqual(region.carriers.map(c=>c.private),[[],[]]);
    assert.deepEqual(region.carriers.map(c=>c.ordered),[[1],[1]]);
    assert.deepEqual(region.scopes.map(s=>s.borrow),[[],[Number(order[0]===2)],[Number(order[0]===0)]]);
    assert.deepEqual(region.carriers.map(c=>steps[c.update].op),['adjust','change']);
  }
  // An update that steals the other accumulator cannot be admitted,
  // even though its numerical type and final shape are unchanged.
  spec.nodes.delta[3]='acc';
  spec.nodes.correct[1]='direction';
  assert.throws(()=>residence(demand(spec),[0,2]),/Ambiguous state update/);
});
