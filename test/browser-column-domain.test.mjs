import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compile,specialize} from '../tools/column-domain/lower.mjs';
import {derive,solve,storage} from '../tools/column-domain/domain.mjs';
import {check} from '../tools/column-domain/check.mjs';
import {quote,select} from '../tools/column-domain/settle.mjs';
import projection from '../prism/column-domain/projection.json' with {type:'json'};
import emission from '../prism/column-domain/emission.json' with {type:'json'};
import {evaluator} from '../prism/obligations/evaluate.mjs';
import {support} from '../prism/obligations/support.mjs';
import {report} from '../tools/column-domain/report.mjs';
import {pricing} from '../bare-metal/context/system/algebra.mjs';

test('Console and residence agree about the shared axis and private carry',()=>{
  const plan=compile(emission);
  assert.deepEqual(plan,projection.plan);
  const {scope,price}=plan.relation;
  assert.equal(price,pricing().key);
  assert.deepEqual(scope.reads.map(x=>x.sharedOver),scope.carriers.map(x=>x.private));
  assert.deepEqual(scope.lease.axes,scope.workers);
  assert.throws(()=>derive({...plan.laws,finish:null},emission));
  const corrupt=structuredClone(emission);
  corrupt.w.wasmBase64=corrupt.w.wasmBase64.slice(1);
  assert.throws(()=>compile(corrupt));
  assert.throws(()=>solve({...scope,workers:scope.carriers[0].ordered},plan.placement.layout));
});

test('the admitted simultaneous footprint covers all tails without a larger check matrix',()=>{
  const {placement,relation}=projection.plan;
  const limits=check(placement);
  assert(limits.peak<=limits.limit&&limits.verification<=limits.verificationLimit);
  const copy=structuredClone(placement);
  copy.heights[copy.width-1]++;
  assert.throws(()=>check(copy));
  assert.throws(()=>check({...placement,width:placement.width-1,heights:placement.heights.slice(0,-1)}));
  const other={...placement.layout,rows:placement.layout.rows*2};
  const next=solve(relation.scope,other);
  assert(next.width>placement.width);
  const paid=storage(other);
  for(const [i,h] of next.heights.entries())assert(paid(i+1,h,next.width).bytes<=next.grant.bytes);
  assert.throws(()=>storage({...other,pointer:0}));
  assert.throws(()=>paid(Number.MAX_SAFE_INTEGER,2,1));
});

test('the ordered block fold and rank lease stay independent of the choice of extent',()=>{
  const base=readFileSync('pages/activations/src/lib.rs','utf8');
  const fold=text=>text.slice(text.indexOf('for (i, block) in blocks.chunks_exact(stride)'),text.indexOf('// The C side obtains'));
  const name=projection.plan.placement.width;
  const generated=specialize(base,name);
  assert.equal(fold(generated),fold(base));
  assert.throws(()=>specialize(base.replace('zip(inputs)','zip(inputs.iter().rev())'),name));
  assert.throws(()=>specialize(base.replace('sum: &mut f32, weight','sum: &mut f64, weight'),name));
});

test('shared placement accounts for the full clock and refuses missing observations',()=>{
  const control={candidate:false,readyMs:2,elapsedMs:8,wallMs:12};
  const candidate={candidate:true,readyMs:5,elapsedMs:7,wallMs:13};
  assert.equal(select({launch:[control,candidate]}).promote,false);
  assert.equal(select({launch:[control,{...candidate,readyMs:2,wallMs:11}]}).promote,true);
  assert.throws(()=>quote([control]));
  assert.throws(()=>quote([control,{...candidate,readyMs:undefined}]));
  assert.throws(()=>quote([control,{...candidate,wallMs:11}]));
});

test('Console binds executable placement, both costs, and independent numerical observations',()=>{
  assert.equal(report('prism/column-domain'),readFileSync('prism/column-domain/README.md','utf8'));
});

test('support evaluation shares equivalent producers and retains no old arguments',()=>{
  const plan=support({inputs:{input:'extent'},operators:{next:{args:['extent'],result:'extent',pure:true}},
    expressions:{a:['next','input'],b:['next','input']},roots:['a','b']});
  let calls=0;
  const ops={next:n=>{calls++;return n+1;}};
  const run=evaluator(plan,ops);
  assert.deepEqual(run(1),[2,2]);
  assert.deepEqual(run(8),[9,9]);
  assert.equal(calls,2);
  assert.throws(()=>run());
  assert.throws(()=>evaluator(plan,{}));
  plan.manifest.outputs.pop();
  assert.throws(()=>evaluator(plan,ops));
});
