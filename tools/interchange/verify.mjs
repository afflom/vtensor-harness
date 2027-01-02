import {sensitivity} from '../visit-price/observe.mjs';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as predecessor} from '../rank-layout/verify.mjs';
import {scales,verifyExposure} from '../linear-use/verify.mjs';
import {histogram,meter,linearAt} from '../residual/meter.mjs';
import {inputs,read,tasks} from '../residual/compare.mjs';
import {account} from '../leaf-join/observe.mjs';
import {evaluate} from './compare.mjs';
import {linked,witness} from './linked.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};

export function activity(bins,sites){
  // One block preparation per strip and one compact evaluation per
  // calibration. Keep this conditional estimate separate from trace bytes.
  const {unit,lanes,capacity}=sites;
  const phases={};
  for(const [phase,rows] of Object.entries(bins)){
    const totals={blocks:0,products:0,copyBytes:0,streamed:0,streamedProducts:0};
    for(const {columns,coefficients,products} of rows){
      assert(Number.isSafeInteger(columns)&&columns>0&&columns<=projection.plan.placement.width);
      assert(Number.isSafeInteger(coefficients)&&coefficients>0&&coefficients%lanes===0);
      assert.equal(products,coefficients*columns);
      if(linearAt(columns))continue;
      totals.blocks+=coefficients/lanes;
      if(columns<=capacity){
        totals.streamed+=coefficients/lanes;
        totals.streamedProducts+=products;
      }
      totals.products+=products;
    }
    totals.copyBytes=(totals.blocks-totals.streamed)*unit;
    totals.avoided=totals.streamed*unit;
    assert(Object.values(totals).every(Number.isSafeInteger));
    phases[phase]=totals;
  }
  return phases;
}

export function plan(dir){
  const prior=predecessor('prism/rank-layout');
  const {decision,selection}=evaluate(dir);
  assert.equal(selection.combined.control,read('prism/rank-layout','selection').decision.selected);
  assert.deepEqual(read(dir,'projection'),projection);
  const proof=read(dir,'loan');
  const sites=linked(dir);
  const rows=read(dir,'rows');
  const oracle=witness(rows,read(dir,'witness'),read(dir,'target-witness'),sites);
  const strip=({times,...row})=>row;
  assert.deepEqual(rows.observations.map(strip),read('prism/linear-use','rows').observations.map(strip));
  const one=read(dir,'scales'),many=read(dir,'shared');
  const limits=scales(rows,one);
  assert.deepEqual(limits,scales(rows,many));
  const width=projection.plan.placement.heights.findIndex((_,j)=>!linearAt(j+1))+1;
  assert(width>1);
  for(const [i,item] of many.observations.entries()){
    assert.equal(item.count,width);
    assert.notEqual(item.digest,one.observations[i].digest);
  }
  const observer=read(dir,'meter');
  assert.deepEqual(observer,meter().proof);
  assert.equal(observer.source,read(dir,'scope').target);
  const entries=f=>Object.fromEntries(tasks.map(k=>[k,f(k)]));
  const samples=entries(k=>read(dir,'exposure-'+k));
  const distributions=entries(k=>histogram(samples[k],sites.lanes));
  const observed=verifyExposure(entries(k=>distributions[k].sample),selection.combined);
  const work=entries(k=>{
    const value=activity(distributions[k].buckets,sites);
    assert.equal(value.compact.blocks,observed[k].sharedBlocks);
    assert.equal(value.compact.products,observed[k].totals.products.shared);
    return value;
  });
  const clocks=entries(task=>[...read(dir,task),...read(dir,'confirmation/'+task)].map(r=>{
    const {outsideInferenceMs,throughLastPayloadMs,remainingMs}=account(r);
    const otherMs=outsideInferenceMs-r.readyMs;
    assert(otherMs>=0);
    return {module:r.module,readyMs:r.readyMs,throughLastPayloadMs,remainingMs,otherMs};
  }));
  // Diagnostics alone. Never replace the full, precommitted comparison.
  const withheld=sensitivity(entries(task=>[...read(dir,task),...read(dir,'confirmation/'+task)].map(
    ({module,elapsedMs,readyMs,wallMs})=>({candidate:module===selection.combined.candidate,elapsedMs,readyMs,wallMs}))));
  const steps=[];
  const add=(id,requires,value,files)=>steps.push({id,requires,payloadKappa:identity({value,files:inputs(files)})});
  add('inherit',[],prior,['prism/rank-layout/equivalence.json','tools/rank-layout/verify.mjs','tools/linear-use/lower.mjs',
    'tools/column-domain/domain.mjs','prism/obligations/demand.mjs','tools/packed-simd.rs','tools/frontier/verify.mjs']);
  add('lease',['inherit'],proof,['tools/interchange/lower.mjs','prism/obligations/interchange.mjs','tools/loan/lower.mjs','prism/obligations/loan.mjs','tools/lanes/browser.sh']);
  add('counter',['inherit'],{trace:read(dir,'witness'),target:read(dir,'target-witness'),oracle},['tools/interchange/witness.sh','tools/interchange/witness.sh','tools/interchange/witness.mjs',
    'tools/scaled/rows.mjs','prism/linear-use/compact.wat']);
  add('equivalent',['lease','counter'],{sites,one,many,limits,rows,wat:identity(readFileSync(join(dir,'compact.wat'),'utf8'))},
    ['tools/interchange/linked.mjs','tools/strip/inspect.sh','tools/linear-use/inspect.sh','tools/linear-use/verify.mjs']);
  add('demand',['lease'],{samples,observer,observed,work},['tools/residual/meter.mjs','tools/residual/diagnose.sh',
    'tools/residual/observe.mjs','tools/linear-use/meter.mjs','tools/linear-use/diagnose.sh']);
  add('prices',['equivalent'],{selection,clocks,withheld,records:entries(k=>read(dir,'confirmation/'+k))},
    ['tools/visit-price/observe.mjs','tools/leaf-join/observe.mjs','bare-metal/context/system/algebra.mjs','prism/obligations/resolution.mjs','tools/interchange/compare.mjs']);
  add('decision',['prices','demand'],decision,['tools/interchange/qualify.sh','tools/interchange/verify.mjs','tools/interchange/report.mjs',
    'test/browser-interchange.test.mjs']);
  return {graph:{action:'create',initialCredits:read(dir,'protocol').checkpoint.credits,steps},
    result:{decision,selection,limits,sites,oracle,observed,work,clocks,withheld}};
}

export function verify(dir){
  const {graph,result}=plan(dir);
  assert.deepEqual(read(dir,'selection'),result);
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  if(mode==='issue'){
    const {graph,result}=plan(dir),receipt=await issue(graph);
    check(graph,receipt);
    writeRecord(join(dir,'selection.json'),result);
    writeRecord(join(dir,'equivalence.json'),receipt);
  }
  console.log(verify(dir));
}
