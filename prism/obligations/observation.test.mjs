import test from 'node:test';
import assert from 'node:assert/strict';
import {observe,rights} from './observation.mjs';
import {identity} from '../../src/prism/intent.mjs';

const scalar='signed',copy=[scalar];
const projection=(x,y)=>({operation:'components',inputs:['input'],results:[x,y],
  signature:{pure:true,args:copy,returns:[scalar,scalar],authority:identity('shared lease'),
    grants:['a','b'].map(name=>({reads:[name],invokes:['verify'+name]}))}});
const combine={operation:'difference',inputs:['left','right'],results:['answer'],
  signature:{args:[scalar,scalar],returns:copy}};
const plan=()=>({sources:[['input',scalar]],copy,roots:['answer'],producers:[
  projection('left','unused'),projection('other','right'),structuredClone(combine)
]});

test('every pair of demanded selectors contributes its own required authority',()=>{
  for(const [i,x] of ['left','unused'].entries())for(const [j,y] of ['other','right'].entries()){
    const request=plan();
    request.producers.at(-1).inputs=[x,y];
    const {steps,lifetimes}=observe(request).manifest;
    assert.equal(steps.length,2);
    const indices=[...new Set([i,j])].sort();
    assert.deepEqual(steps[0].indices,indices);
    const names=indices.map(n=>['a','b'][n]);
    assert.deepEqual(rights(indices,request.producers[0].signature),
      {reads:names,invokes:names.map(n=>'verify'+n)});
    assert.deepEqual(steps[1].inputs,[i+1,j+1]);
    assert.deepEqual(lifetimes.flat().filter(x=>x.step===1).map(x=>x.index).sort(),[0,1]);
    assert.equal(observe({...request,producers:request.producers.toReversed()}).key,observe(request).key);
  }
});

test('authority, failure convention, law and effects distinguish identical shapes',()=>{
  for(const edit of [
    x=>x.authority=identity('other lease'),x=>x.grants[1].reads.push('independent'),
    x=>x.fallible=true,x=>x.checked=true,x=>x.pure=false,x=>x.law=identity('different arithmetic')
  ]){
    const request=plan();
    edit(request.producers[1].signature);
    assert.equal(observe(request).manifest.steps.length,3,String(edit));
  }
  const request=plan();
  request.producers[1].signature.law='components';
  assert.throws(()=>observe(request),/law/);
});

test('causal effects form an ordered prefix with distinct identities',()=>{
  const request=plan();
  for(const call of request.producers)call.signature.pure=false;
  const full=observe(request);
  const prefix=observe({...request,roots:['left']});
  const {steps}=full.manifest;
  assert.deepEqual(steps.map(s=>s.after),[null,0,1]);
  assert.equal(steps[0].key,prefix.manifest.steps[0].key);
  assert.notEqual(steps[0].key,steps[1].key);
  request.producers[0].signature.authority=identity('withdrawn');
  const changed=observe(request);
  assert(changed.manifest.steps.every((s,i)=>s.key!==steps[i].key));
});

test('a linear source cannot be duplicated or silently skipped by a root',()=>{
  const request=plan();
  request.copy=[];
  assert.throws(()=>observe(request),/multiple owners/);
  request.sources.push(['unusedLease','linear']);
  assert.throws(()=>observe(request),/linear input/);
  const valid=plan();
  valid.producers.at(-1).results=['@0'];valid.roots=['@0'];
  assert.equal(observe(valid).key,observe(plan()).key);
});

test('joint observation retains every occurrence and the order of independent effects',()=>{
  const request=plan();
  request.roots=['answer','right','left','right'];
  const shared=observe(request).manifest;
  const [x,y]=shared.steps[0].results;
  assert.deepEqual(shared.outputs,[shared.steps[1].results[0],y,x,y]);
  assert.deepEqual(shared.lifetimes[y],[{step:1,index:1},{step:2,index:1},{step:2,index:3}]);
  const independent=request.producers.slice(0,-1);
  for(const [i,call] of independent.entries()){
    call.signature.fallible=true;
    call.operation='effect'+i;
  }
  const ordered=observe(request).manifest;
  assert.deepEqual(ordered.steps.map(step=>step.after),[null,0,1]);
  const prefix=observe({...request,roots:['left','right']}).manifest;
  assert.deepEqual(prefix.steps,ordered.steps.slice(0,-1));
  const other=observe({...request,roots:['right','left']}).manifest;
  assert.deepEqual(other.steps.map(s=>s.operation),['effect1','effect0']);
  assert.notEqual(other.steps[1].key,prefix.steps[0].key);
});

test('a selector cannot merge two distinct input bindings of the same type',()=>{
  const request=plan();
  request.sources.push(['second',scalar]);
  request.producers[1].inputs=['second'];
  const {steps}=observe(request).manifest;
  assert.deepEqual(steps.map(s=>s.inputs),[[0],[1],[2,5]]);
  assert.deepEqual(steps.map(s=>s.indices),[[0],[1],[0]]);
  assert.notEqual(steps[0].key,steps[1].key);
});

test('extending roots cannot move an earlier effect or a checked failure',()=>{
  // Exercise both orders of a mutation and a checked pure operation,
  // including equivalent requests separated by different effects.
  const sources=[['n',scalar]];
  const producers=['write','check','write','check'].map((operation,i)=>({
    operation,inputs:['n'],results:['result'+i],
    signature:{args:copy,returns:copy,...(operation==='check'
      ?{pure:true,checked:true,law:identity('checked integer')}:{})}
  }));
  function visit(roots,remaining){
    const compile=ids=>observe({sources,copy,roots:ids,producers}).manifest.steps;
    const steps=compile(roots);
    const expected=roots.map(id=>producers.find(p=>p.results[0]===id).operation);
    const first=expected.indexOf('check');
    assert.deepEqual(steps.map(s=>s.operation),expected.filter((op,i)=>op!=='check'||i===first));
    // On failure, all later actions must be unreachable. On success the
    // same pure check on the same input cannot fail at a later occurrence.
    assert.equal(steps.findIndex(s=>s.operation==='check'),first);
    if(roots.length>1){
      const prefix=compile(roots.slice(0,-1));
      assert.deepEqual(prefix,steps.slice(0,prefix.length));
    }
    for(const id of remaining)visit([...roots,id],remaining.filter(v=>v!==id));
  }
  const ids=producers.flatMap(p=>p.results);
  for(const id of ids)visit([id],ids.filter(v=>v!==id));
});
