import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as prior} from '../price-scope/verify.mjs';
import {evaluate} from '../column-domain/verify.mjs';
import {resolve} from '../column-domain/resolve.mjs';
import {verifyRun} from '../interleave/observe.mjs';
import {checkJoins} from '../joins/observe.mjs';
import {partition} from '../settle/observe.mjs';
import {geometry} from '../grid-index/verify.mjs';
import {derive,evidence,reference as binding} from './lower.mjs';
import {linked} from './linked.mjs';
import {meter,account} from './meter.mjs';
import authority from '../../prism/price-scope/equivalence.json' with {type:'json'};
import projection from '../../prism/price-scope/projection.json' with {type:'json'};
import acquisition from '../../prism/price-scope/scope.json' with {type:'json'};
import parent from '../../prism/settle/lifecycle.json' with {type:'json'};
const read=(dir,k)=>JSON.parse(readFileSync(join(dir,k+'.json')));
const sources=paths=>paths.map(p=>[p,identity(readFileSync(p,'utf8'))]);
const reference={prefill:parent.runs.prefill,generation:parent.runs.trial};
export function scales(rows,record){
  assert.deepEqual(record.providers,rows.providers);
  const first=geometry(rows).map(({suffix,width,rows,leaf,prices})=>{
    assert.equal(prices[0].columns,1);
    return {suffix,width,rows,leaf};
  });
  const tests=record.observations;
  assert.deepEqual(tests.map(({suffix,width,rows,leaf})=>({suffix,width,rows,leaf})),first);
  let accepted=0,rejected=0;
  // IEEE binary16 has five exponent bits and a ten-bit significand field.
  const nonfinite=0x7c00,sign=0x8000,fraction=0x03ff;
  for(const t of tests){
    assert.match(t.digest,/^[a-f0-9]{64}$/);
    assert.deepEqual(t.rejected,[nonfinite,nonfinite|fraction,sign|nonfinite,sign|nonfinite|fraction]);
    assert.equal(t.accepted,nonfinite*2);
    accepted+=t.accepted;
    rejected+=t.rejected.length;
  }
  return {accepted,rejected};
}

export function verifyExposure(samples,selection){
  const summary={};
  const images=new Set();
  assert.deepEqual(Object.keys(samples).sort(),Object.keys(reference).sort());
  for(const [task,row] of Object.entries(samples)){
    const control=reference[task];
    verifyRun(row,control);
    checkJoins(row.pins,row.elapsedMs);
    partition(row.pins);
    assert.equal(row.workers,selection.workers);
    assert.equal(row.operands,control.operands);
    assert.equal(row.usage.cached,0);
    for(const k of ['routeMacs','routeCoefficients','transportColumns','transportProducts'])
      assert.equal(row.pins[k],control.pins[k]);
    assert.match(row.module,/^[a-f0-9]{64}$/);
    assert(![selection.control,selection.candidate].includes(row.module));
    images.add(row.module);
    summary[task]=account(row);
  }
  assert.equal(images.size,1);
  return summary;
}

// The axis proof is only valid within one visit. Bind it to a local
// value with exactly one consuming site, no retained reference, and
// one use in the compact closure. A new use requires a new derivation.
export function lifetime(source=binding()){
  const body=source.match(/unsafe fn visit<[^]*?\n\}/)[0];
  const operation=source.match(/macro_rules! compact [^]*?\n\}/)[0];
  const uses=s=>s.match(/\bweight\b/g)?.length;
  assert.equal(uses(body),2);
  assert.equal(uses(operation),2);
  assert(body.includes('let weight = prepare(block).unwrap_or_else'));
  assert(body.includes('for (sum, &input) in sums.iter_mut().zip(inputs) {\n                apply(sum, &weight, input, i);'));
  assert(operation.includes('weight: &rows::simd::Compact'));
  assert(operation.includes('*sum += weight.term(x.scale, &x.codes);'));
  assert.equal(body.split('apply(').length,2);
  assert(body.indexOf('output.add(')>body.indexOf('finish(sum)'));
  assert.deepEqual([body,operation], [binding().match(/unsafe fn visit<[^]*?\n\}/)[0],
    binding().match(/macro_rules! compact [^]*?\n\}/)[0]]);
  return {visit:identity(body),consumer:identity(operation)};
}

export function plan(dir){
  const receipt=prior('prism/price-scope');
  const {linear,rows:target,...base}=read(dir,'projection');
  assert.deepEqual({...base,rows:linear.predecessor},projection);
  assert.notEqual(target,projection.rows);
  assert.deepEqual(linear,evidence(derive(read(dir,'emission')).proof));
  assert.deepEqual(read(dir,'scope'),acquisition);
  const selection=evaluate(dir),decision=resolve(selection);
  const rows=read(dir,'rows'),boundary=read(dir,'scales');
  const limits=scales(rows,boundary);
  const instructions=read(dir,'instructions');
  assert.deepEqual(instructions.map(i=>[i.module,i.symbol]),
    rows.providers.flatMap(p=>Object.keys(p.stats).filter(k=>k.startsWith('prism_compact_')).sort().map(k=>[p.module,k])));
  for(const i of instructions){
    const {stats}=rows.providers.find(p=>p.module===i.module);
    assert.equal(i.dots,stats[i.symbol].dot);
    for(const k of ['copies','loads','stores','dots'])assert(Number.isSafeInteger(i[k])&&i[k]>=0);
  }
  const sections=readFileSync(join(dir,'compact.wat'),'utf8');
  const sites=linked(sections,instructions,selection.combined.candidate);
  const observer=read(dir,'meter');
  assert.deepEqual(observer,meter().proof);
  assert.equal(observer.source,acquisition.target);
  const tasks=Object.keys(reference);
  const samples=Object.fromEntries(tasks.map(k=>[k,read(dir,'exposure-'+k)]));
  const observed=verifyExposure(samples,selection.combined);
  const steps=[];
  const add=(id,requires,evidence,files)=>steps.push({id,requires,payloadKappa:identity({evidence,files:sources(files)})});
  add('prior',[],receipt,['prism/price-scope/projection.json','prism/price-scope/scope.json']);
  add('linear',['prior'],{linear,target,lifetime:lifetime()},['prism/obligations/linear.mjs','prism/obligations/finite.mjs',
    'tools/linear-use/lower.mjs','tools/linear-use/build.sh','tools/packed-simd.rs','prism/products/packed.rs',
    'tools/browser-fold.patch','tools/scaled/lower.mjs']);
  add('numerical',['linear'],{boundary,limits,instructions,sites,wat:identity(sections),rows:identity(rows)},['tools/linear-use/scales.mjs',
    'tools/scaled/rows.mjs','tools/strip/inspect.sh','tools/linear-use/inspect.sh','tools/linear-use/linked.mjs','tools/linear-use/measure.sh']);
  add('demand',['linear'],{observer,samples,observed},['tools/linear-use/meter.mjs','tools/linear-use/probe.mjs',
    'tools/linear-use/diagnose.sh','tools/grid-index/trial.mjs','tools/scaled/trial.mjs','tools/dispatch/diagnostic.mjs']);
  add('timing',['numerical'],{selection,confirmation:tasks.map(k=>read(dir,'confirmation/'+k))},
    ['tools/linear-use/qualify.sh','tools/column-domain/verify.mjs','tools/column-domain/resolve.mjs']);
  add('decision',['demand','timing'],decision,['tools/linear-use/verify.mjs','tools/linear-use/report.mjs','test/browser-linear-use.test.mjs']);
  const graph={action:'create',initialCredits:authority.checkpoint.credits,steps};
  return {graph,result:{selection,decision,limits,sites,observed}};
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
