import test from 'node:test';
import assert from 'node:assert/strict';
import {finite,ranges,lowerFinite} from './finite.mjs';
import {support,lowerSupport} from './support.mjs';

function parameters([consumer,session,position]){
  return {axes:[consumer,session,position],partition:[consumer],reduce:[position],
    ports:[{axes:[consumer,position],interval:[-2,1]},
      {axes:[position,session],interval:[-4,3]}],write:[session,consumer]};
}
const example=()=>parameters(['request','session','position']);

test('the substituted coordinate follows the consumer partition, independent of spelling',()=>{
  const p=finite(example());
  assert.deepEqual(p,finite(parameters(['a','b','c'])));
  assert.equal(p.cut.slot,0);
  const other=finite({...example(),partition:['session']});
  assert.equal(other.cut.slot,1);
  assert.notEqual(p.key,other.key);
  assert.deepEqual(p.region.scopes.map(s=>s.borrow),[[1],[0]]);
  assert.deepEqual(other.region.scopes.map(s=>s.borrow),[[0],[1]]);
  assert.deepEqual(ranges(p,{2:3},6).stages,[['-2','1'],['-6','8'],['-18','24']]);
  assert.throws(()=>ranges(p,{2:4},6),/overflow/);
  assert.throws(()=>ranges(p,{},6),/extent/);
});

test('the selected value and its lower bound survive a signed substitution',()=>{
  for (const x of [-4,0,3])for (let m=-2;m<=1;m++){
    const plan=finite(example());
    let table;
    const binding={
      tabulate:(axis,f)=>[f(0)],
      domain:(count,start,f)=>Array.from({length:count},(_,i)=>f(start+i)),
      input:(slot,indices,bound)=>{
        assert.deepEqual([slot,indices,bound],[1,[0],[1]]);
        return x;
      },
      multiply:(a,b)=>a*b,
      fold:(axis,f)=>table?f(0):null,
      index:(slot,indices,bound,start)=>{
        assert.deepEqual([slot,indices,bound],[0,[0],[0]]);
        return m-start;
      },
      lookup:([i],v)=>table[i][v]
    };
    table=lowerFinite(plan,[1],binding).build;
    assert.equal(lowerFinite(plan,[1],binding).evaluate,m*x);
  }
});

test('reject ambiguous, unaccounted or changed domains before emitting loops',()=>{
  const spec=example();
  assert.throws(()=>finite({...spec,partition:spec.write}),/unique/);
  assert.throws(()=>finite({...spec,reduce:['position','position']}),/product/);
  assert.throws(()=>finite({...spec,ignored:true}),/product/);
  assert.throws(()=>lowerFinite(finite(spec),[],{}),/Unbound/);
  const plan=finite(spec);
  plan.cut.values++;
  assert.throws(()=>lowerFinite(plan,[1],{}),/Changed/);
  assert.throws(()=>ranges(plan,{2:3},8),/Invalid/);
});

test('only the original typed and unchanged support is executable',()=>{
  const plan=support({inputs:{a:'ticks',b:'ticks'},operators:{
    join:{args:['ticks','ticks'],result:'ticks',pure:true}},
    expressions:{v:['join','a','b']},roots:['v']});
  const lower=graph=>lowerSupport(graph,['x','y'],{join:(a,b)=>a+'.max('+b+')'});
  assert.deepEqual(lower(plan).lines,['let s2=x.max(y);']);
  assert.throws(()=>lower(structuredClone(plan)),/unbound/);
  plan.manifest.steps[0].inputs.reverse();
  assert.throws(()=>lower(plan),/unbound/);
});
