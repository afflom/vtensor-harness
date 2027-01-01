import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {demand} from '../prism/obligations/demand.mjs';
import {loan} from '../prism/obligations/loan.mjs';
import {read} from '../tools/residual/compare.mjs';
import {lower} from '../tools/loan/lower.mjs';
import {linked,witness} from '../tools/loan/linked.mjs';
import {activity} from '../tools/loan/verify.mjs';
import {report} from '../tools/loan/report.mjs';

const dir='prism/loan',input=k=>read(dir,k);
const difference=(xs,ys)=>xs.filter(x=>!ys.includes(x));
function fixture({mode='immutable',observe=false,rename='p'}={}){
  return demand({
    axes:['row','activation'],
    sources:[['w','packed',mode,['row']],['x','input','seed',['activation']]],
    instructions:{
      prepare:{inputs:['packed'],output:'view',law:identity('read')},
      use:{inputs:['view','input'],output:'term',law:identity('apply')},
      reuse:{inputs:['view','term'],output:'value',law:identity('combine')}
    },
    nodes:{[rename]:['prepare','w'],a:['use',rename,'x'],b:['reuse',rename,'a']},
    observations:[['b','value',['activation','row']],...(observe?[[rename,'view',['row']]]:[])]
  });
}
test('the loan covers all consumer coordinates through their last use',()=>{
  const run=opt=>loan(fixture(opt),[0],0,difference);
  const compiled=run();
  assert.deepEqual(compiled,run({rename:'relabeled'}));
  assert.deepEqual(compiled.view.uses,[{step:1,over:[1]},{step:2,over:[1]}]);
  assert.equal(compiled.view.last,2);
  assert.throws(()=>run({mode:'seed'}));
  assert.throws(()=>run({observe:true}));
  assert.throws(()=>loan(fixture(),[1],0,difference));
  assert.throws(()=>loan(fixture(),[0],1,difference));
  const changed=fixture();
  changed.manifest.release.at(-1).length=0;
  assert.throws(()=>loan(changed,[0],0,difference));
});

test('compiled scope lends the checked operand around the entire column loop',()=>{
  const emission=input('emission');
  const {proof,rows,simd}=lower(emission);
  const {rows:target,...expected}=input('loan');
  assert.deepEqual(proof,expected);
  assert.notEqual(target,input('projection').rows);
  assert.match(simd,/FnOnce\(&Compact<'_>\)/);
  assert.deepEqual(Array.from(simd.matchAll(/block\.group\((\d+)\)/g),m=>Number(m[1])),proof.order);
  assert.match(simd,/self\.groups\.iter\(\)\.zip/);
  assert(!simd.includes('unsafe'));
  assert.match(rows,/prepare\(block\).unwrap_or_else[^;]+;\s+rows::simd::Compact::lend\(weight, \|weight\| \{\s+for \(sum, &input\)/);
  const invalid=input('projection');
  invalid.plan.relation.scope.reads[0].sharedOver.length=0;
  assert.throws(()=>lower(emission,invalid));
  assert.throws(()=>lower(emission,undefined,rows));
});

test('a private linked counter agrees with every bitwise result and strip extent',()=>{
  const sites=linked(dir),rows=input('rows'),trace=input('witness');
  assert.deepEqual(witness(rows,trace,sites),input('selection').oracle);
  for(const site of sites.after)assert.deepEqual(site.copies,[]);
  for(const row of [trace.observations[0],trace.observations.at(-1)]){
    row.bytes+=sites.unit;
    assert.throws(()=>witness(rows,trace,sites));
    row.bytes-=sites.unit;
  }
  trace.observations[0].digest=trace.observations[1].digest;
  assert.throws(()=>witness(rows,trace,sites));
});

test('a shared block has one preparation while numerical work grows with its consumers',()=>{
  const sites=linked(dir);
  const {width}=input('projection').plan.placement;
  const bin=n=>({columns:n,coefficients:sites.lanes,products:n*sites.lanes});
  const {shared,single}=activity({shared:[bin(width)],single:[bin(1)]},sites);
  assert.equal(shared.copyBytes,sites.unit);
  assert.equal(shared.products,width*sites.lanes);
  assert.equal(single.copyBytes,0);
  assert.throws(()=>activity({large:[bin(width+1)]},sites));
  assert.throws(()=>activity({wrong:[{...bin(width),products:sites.lanes}]},sites));
});
test('Console binds the scoped realization, byte evidence and full comparison',()=>{
  assert.equal(report(dir),readFileSync(dir+'/README.md','utf8'));
});
