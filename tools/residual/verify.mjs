import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {factors,partition} from '../../prism/obligations/factor-cost.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {meter,histogram,linearAt} from './meter.mjs';
import {linked} from '../linear-use/linked.mjs';
import {verify as parent,verifyExposure,scales} from '../linear-use/verify.mjs';
import {compose} from './lower.mjs';
import {evaluate,inputs,read,tasks} from './compare.mjs';
import layout from '../../prism/scaled/image.json' with {type:'json'};
import earlier from '../../prism/linear-use/selection.json' with {type:'json'};
import scope from '../../prism/price-scope/scope.json' with {type:'json'};

export function counts(proof,row,sizes){
  const {groups,lanes,words:partials,preparedBytes}=proof;
  const {originalBytes:unit,scaledBytes:scaled}=sizes;
  assert.equal(scaled,preparedBytes);
  const {sharedBlocks:blocks,totals}=row;
  const prepared=totals.coefficients.shared/lanes;
  const consumed=totals.products.shared/lanes;
  assert.equal(prepared,blocks*groups);
  assert(consumed>=prepared+prepared);
  const {work,price}=factors();
  const {floor:uniformMinimum,...values}=price({prepared,consumed,lanes,partials,unit,scaled,blocks});
  return {relation:work.key,blocks,prepared,consumed,uniformMinimum,...values};
}

// Compare both projections on the same disclosed visits. Preserve width
// until after the minimum, since opposite signs can cancel in aggregate.
export function coverage(proof,trace,buckets,sizes){
  const {demand,totals}=trace;
  const {groups,lanes,words:partials}=proof;
  const {originalBytes:unit,scaledBytes:scaled}=sizes;
  const {price,work}=factors();
  const {resolve,relation}=partition();
  assert.equal(scope.programs.filter(k=>k==='compact').length,1);
  assert.equal(scope.evaluations,demand.evaluations);
  const phases={};
  for(const [phase,bins] of Object.entries(buckets)){
    const sum={dependent:0,fold:0,expand:0,floor:0};
    const seen=new Set();
    for(const {columns,coefficients,products} of bins){
      assert(!seen.has(columns)&&products===coefficients*columns);
      seen.add(columns);
      if(linearAt(columns))continue;
      const prepared=coefficients/lanes;
      const row=price({prepared,consumed:products/lanes,lanes,partials,unit,scaled,blocks:prepared/groups});
      for(const key of Object.keys(sum)){
        sum[key]+=row[key];
        assert(Number.isSafeInteger(sum[key]));
      }
    }
    phases[phase]=sum;
  }
  const {compact,calibration}=phases;
  assert.equal(compact.dependent,totals.products.shared);
  assert.equal(demand.pricedProducts,buckets.calibration.reduce((s,t)=>s+t.products,0));
  const ordinary=Object.entries(demand.tiles).filter(([k])=>!k.endsWith('_calibration'))
    .reduce((s,[,t])=>s+t.products,0);
  const balance=resolve(ordinary,demand.pricedProducts,compact.dependent,calibration.dependent,demand.evaluations);
  assert.equal(balance.total,demand.executedProducts);
  return {relation,factors:work.key,phases,...balance};
}

export function boundary(rows,one,many,sizes,proof){
  const {originalBytes,scaledBytes,cases}=layout;
  assert.deepEqual(sizes,{originalBytes,scaledBytes,cases});
  assert.equal(layout.proof.output,proof.shared);
  assert.equal(layout.proof.key,proof.integer);
  const single=scales(rows,one),shared=scales(rows,many);
  assert.deepEqual(shared,single);
  const [count]=many.observations.map(t=>t.count);
  assert(Number.isSafeInteger(count)&&count>1);
  for(const [i,t] of many.observations.entries()){
    assert.equal(t.count,count);
    assert.notEqual(t.digest,one.observations[i].digest);
  }
  const {providers,observations}=rows;
  assert.equal(providers[0].module,earlier.decision.selected);
  // Replaying the same fixtures must reproduce the actual linked
  // outputs, across the whole admitted domain and its strip boundary.
  const withoutTime=({times,...observation})=>observation;
  assert.deepEqual(observations.map(withoutTime),read('prism/linear-use','rows').observations.map(withoutTime));
  return {single,shared,count,cases,originalBytes,scaledBytes};
}

export function plan(dir){
  const prior=parent('prism/linear-use');
  const {selection,decision}=evaluate(dir);
  const {proof}=compose(read(dir,'emission'),read(dir,'projection'));
  assert.deepEqual(proof,read(dir,'residual'));
  const rows=read(dir,'rows');
  const sizes=read(dir,'layout');
  const unit=read(dir,'scales'),shared=read(dir,'shared');
  const limits=boundary(rows,unit,shared,sizes,proof);
  const instructions=read(dir,'instructions');
  const wat=readFileSync(join(dir,'compact.wat'),'utf8');
  const sites=linked(wat,instructions,selection.combined.candidate);
  const expected=read('prism/linear-use','instructions').filter(p=>p.module===selection.combined.control);
  assert.deepEqual(instructions.filter(p=>p.module===selection.combined.control),expected);
  assert.equal(instructions.length,rows.providers.length*expected.length);
  for(const site of sites){
    const old=earlier.sites.find(v=>v.symbol===site.symbol);
    assert.deepEqual(site.single,old.single);
    assert.equal(site.other.dots,old.other.dots*proof.vectors);
  }
  const samples=Object.fromEntries(tasks.map(k=>[k,read(dir,'exposure-'+k)]));
  const observer=read(dir,'meter');
  assert.deepEqual(observer,meter().proof);
  assert.equal(observer.source,scope.target);
  const distribution=Object.fromEntries(tasks.map(k=>[k,histogram(samples[k],proof.groups*proof.lanes)]));
  const observed=verifyExposure(Object.fromEntries(tasks.map(k=>[k,distribution[k].sample])),selection.combined);
  const widths=Object.fromEntries(tasks.map(k=>[k,distribution[k].buckets]));
  const activity=Object.fromEntries(tasks.map(k=>[k,{prior:counts(proof,earlier.observed[k],sizes),
    candidate:counts(proof,observed[k],sizes)}]));
  const reach=Object.fromEntries(tasks.map(k=>[k,coverage(proof,observed[k],widths[k],sizes)]));
  const steps=[];
  function add(id,requires,value,files){
    steps.push({id,requires,payloadKappa:identity({value,files:inputs(files)})});
  }
  add('prior',[],prior,['prism/linear-use/delivery.json','prism/linear-use/lineage.json','tools/interleave/history.mjs',
    'tools/linear-use/lineage.mjs','tools/linear-use/lower.mjs','tools/frontier/verify.mjs']);
  add('compose',['prior'],proof,['prism/obligations/linear.mjs','prism/obligations/finite.mjs','tools/scaled/lower.mjs',
    'tools/packed-simd.rs','prism/products/grid.rs','tools/linear-use/build.sh','tools/lanes/browser.sh']);
  add('equivalent',['compose'],{unit,shared,limits,sites,instructions,wat:identity(wat)},['tools/linear-use/scales.mjs',
    'tools/scaled/check.rs','tools/scaled/check.mjs','tools/linear-use/linked.mjs','tools/strip/inspect.sh',
    'tools/scaled/rows.mjs','tools/column-domain/rows.mjs','tools/linear-use/inspect.sh']);
  add('work',['compose'],{samples,observer,observed,activity,widths,reach},['prism/obligations/factor-cost.mjs','prism/obligations/support.mjs','prism/obligations/evaluate.mjs','tools/linear-use/meter.mjs','tools/residual/meter.mjs',
    'tools/linear-use/probe.mjs','tools/linear-use/diagnose.sh','tools/residual/diagnose.sh','tools/residual/observe.mjs']);
  add('time',['equivalent'],{selection,second:tasks.map(k=>read(dir,'confirmation/'+k))},
    ['bare-metal/context/system/algebra.mjs','prism/obligations/resolution.mjs','tools/column-domain/resolve.mjs']);
  add('decision',['time','work'],decision,['tools/residual/verify.mjs','tools/residual/report.mjs',
    'tools/residual/qualify.sh','test/browser-residual.test.mjs']);
  const graph={action:'create',initialCredits:read(dir,'protocol').checkpoint.credits,steps};
  return {graph,result:{decision,selection,limits,sites,activity,observed,widths,reach}};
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
