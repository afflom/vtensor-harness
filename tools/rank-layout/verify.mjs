import assert from 'node:assert/strict';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as parent} from '../residual/verify.mjs';
import {read,inputs,tasks} from '../residual/compare.mjs';
import {meter,histogram} from '../residual/meter.mjs';
import {verifyExposure} from '../linear-use/verify.mjs';
import {lower} from './lower.mjs';
import {evaluate} from './compare.mjs';
import {transposeVisit} from './axes.mjs';
import {linked,domain,work,alternatives} from './evidence.mjs';

export function plan(dir){
  const previous=parent('prism/residual');
  const {selection,decision}=evaluate(dir);
  const {proof}=lower(read(dir,'emission'));
  assert.deepEqual(proof,read(dir,'layout'));
  assert.deepEqual(read(dir,'projection'),read('prism/residual','projection'));
  assert.deepEqual(read(dir,'scope'),read('prism/residual','scope'));
  const limits=domain(read(dir,'domain'),read(dir,'differential'));
  const rows=read(dir,'rows');
  const {sites,summary}=linked(rows,proof);
  const {binding}=transposeVisit(read(dir,'emission'));
  const peers=read(dir,'peers');
  const comparison=alternatives(peers,binding,rows,proof);
  const observer=meter().proof;
  assert.deepEqual(observer,read(dir,'meter'));
  assert.equal(observer.source,read(dir,'scope').target);
  const samples=Object.fromEntries(tasks.map(k=>[k,read(dir,'exposure-'+k)]));
  const size=proof.groups*proof.lanes;
  const scoped=Object.fromEntries(tasks.map(k=>[k,histogram(samples[k],size).sample]));
  const observed=verifyExposure(scoped,selection.combined);
  const prior=read('prism/residual','selection');
  assert.equal(selection.combined.control,prior.decision.selected);
  const activity=Object.fromEntries(tasks.map(k=>[k,work(proof,observed[k])]));
  const steps=[];
  function add(id,requires,value,files){
    steps.push({id,requires,payloadKappa:identity({value,files:inputs(files)})});
  }
  add('prior',[],previous,['prism/residual/equivalence.json','prism/residual/selection.json','tools/linear-use/lower.mjs',
    'tools/frontier/verify.mjs','tools/lanes/browser.sh','tools/interleave/lower.mjs','tools/grid-index/lower.mjs']);
  add('mapping',['prior'],proof,['tools/browser-ranks.rs','prism/products/symbols.rs','prism/products/packed.rs',
    'prism/products/rows.rs','prism/obligations/support.mjs','prism/obligations/evaluate.mjs']);
  add('equivalent',['mapping'],{limits,sites,summary},['tools/check-rank-rows.rs','tools/check-rank-rows.sh',
    'tools/prove-ranks.rs','tools/prove-ranks.sh','tools/rank-layout/evidence.mjs','tools/scaled/inspect.sh']);
  add('demand',['mapping'],{samples,observer,observed,activity},['tools/browser-ranks.patch','src/prism/executable.mjs',
    'tools/linear-use/meter.mjs','tools/residual/meter.mjs','tools/residual/diagnose.sh','tools/residual/observe.mjs']);
  add('time',['equivalent'],{selection,records:tasks.map(k=>read(dir,'confirmation/'+k))},
    ['bare-metal/context/system/algebra.mjs','prism/obligations/resolution.mjs']);
  add('comparison',['equivalent'],{peers,comparison},['tools/rank-layout/axes.mjs','tools/rank-layout/peers.mjs',
    'tools/column-domain/domain.mjs','prism/obligations/demand.mjs','tools/column-domain/lower.mjs']);
  add('decision',['time','demand'],decision,['tools/rank-layout/verify.mjs','tools/rank-layout/report.mjs',
    'tools/rank-layout/qualify.sh','test/browser-rank-layout.test.mjs']);
  const graph={action:'create',initialCredits:read(dir,'protocol').checkpoint.credits,steps};
  return {graph,result:{decision,selection,limits,sites,summary,comparison,activity,observed}};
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
