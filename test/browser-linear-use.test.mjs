import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {linear} from '../prism/obligations/linear.mjs';
import {derive,reference,dispatch,evidence} from '../tools/linear-use/lower.mjs';
import {account,meter} from '../tools/linear-use/meter.mjs';
import {scales,lifetime} from '../tools/linear-use/verify.mjs';
import {linked} from '../tools/linear-use/linked.mjs';
import {report} from '../tools/linear-use/report.mjs';
const dir='prism/linear-use';
const read=k=>JSON.parse(readFileSync(dir+'/'+k+'.json'));
const difference=(a,b)=>a.filter(x=>!b.includes(x));

test('a producer can move to its consumer only over a unit joint support',()=>{
  const {scope}=read('projection').plan.relation;
  const x=linear(scope,difference);
  assert.equal(x.linearAt(1),true);
  assert.equal(x.linearAt(0),false);
  assert.equal(x.linearAt(Number.MAX_SAFE_INTEGER),false);
  assert.throws(()=>x.linearAt(-1));
  assert.throws(()=>x.linearAt(1,1));
  const more=structuredClone(scope);
  const axis=Math.max(...more.writes[0],...more.carriers[0].ordered)+1;
  more.writes[0].push(axis);
  assert.throws(()=>linear(more,difference));
  more.reads[0].sharedOver.push(axis);
  more.carriers[0].private.push(axis);
  const y=linear(more,difference);
  assert(y.linearAt(1,1));
  for(const n of [0,2,Number.MAX_SAFE_INTEGER]){
    assert(!y.linearAt(n,1));
    assert(!y.linearAt(1,n));
    assert(!y.linearAt(n,n));
  }
  more.carriers[0].ordered.push(axis);
  assert.throws(()=>linear(more,difference));
});

test('binding retains the admitted numerical bodies and ordered row checks',()=>{
  const {proof,target}=derive();
  assert.deepEqual(evidence(proof),read('projection').linear);
  const src=reference(),bound=dispatch(src,proof.predicate);
  assert.equal(identity(target),proof.target);
  assert.equal(bound.split('finish(sum).unwrap_or_else').length,src.split('finish(sum).unwrap_or_else').length);
  assert.equal(bound.split('rows::simd::Compact::read').length,src.split('rows::simd::Compact::read').length);
  assert.throws(()=>lifetime(src.replace('apply(sum,','retain(&weight);apply(sum,')));
  assert.throws(()=>lifetime(src.replaceAll('*sum += weight.term','let _ = &weight; *sum += weight.term')));
  assert.throws(()=>dispatch(src.replace('prepare(block)','prepare(other)'),proof.predicate));
  assert.throws(()=>derive(undefined,target));
});

test('the linked scale witness binds every row geometry to the measured programs',()=>{
  const rows=read('rows'),boundary=read('scales');
  const actual=scales(rows,boundary);
  assert.deepEqual(actual,read('selection').limits);
  boundary.observations[0].rejected.pop();
  assert.throws(()=>scales(rows,boundary));
});

test('linear and shared visits exactly partition useful compact computation',()=>{
  assert.deepEqual(meter().proof,read('meter'));
  for(const k of ['generation','prefill']){
    const row=read('exposure-'+k);
    assert.deepEqual(account(row),read('selection').observed[k]);
    for(const key of ['linear_products','publish_products','borrow_products']){
      const support={...row.support,[key]:row.support[key]+1};
      assert.throws(()=>account({...row,support}));
    }
  }
});

test('the sealed comparison derives the same decision and public report',()=>{
  assert.equal(report(dir),readFileSync(dir+'/README.md','utf8'));
});

test('the linked unit arm retains its signed dot and never publishes intermediate vectors',()=>{
  const {sites,selection}=read('selection');
  const replay=wat=>linked(wat,read('instructions'),selection.combined.candidate);
  const source=readFileSync(dir+'/compact.wat','utf8');
  assert.deepEqual(replay(source),sites);
  assert.throws(()=>replay(source.replace('i32x4.dot_i16x8_s','i32x4.add')));
  assert.throws(()=>replay(source.replace('f32.store','v128.store')));
  assert.throws(()=>replay(source.replace('f32.store','call 0\nf32.store')));
});
