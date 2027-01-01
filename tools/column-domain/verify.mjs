import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as prior} from '../grid-index/verify.mjs';
import {execution,meter} from '../grid-index/meter.mjs';
import {checkJoins} from '../joins/observe.mjs';
import {verifyRun} from '../interleave/observe.mjs';
import {assess} from '../scaled/verify.mjs';
import {partition} from '../settle/observe.mjs';
import {compile} from './lower.mjs';
import {check as capacity} from './check.mjs';
import {select} from './settle.mjs';
import admitted from '../../prism/quotient/binding.json' with {type:'json'};
import binding from '../../prism/dispatch/binding.json' with {type:'json'};
import authority from '../../prism/grid-index/equivalence.json' with {type:'json'};
import parent from '../../prism/settle/lifecycle.json' with {type:'json'};
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json')));
const sources=paths=>paths.map(p=>[p,identity(readFileSync(p,'utf8'))]);
const tool='tools/column-domain/';
const workloads=['prefill','generation'];
const sample=dir=>Object.fromEntries(workloads.map(k=>[k,read(dir,k)]));
const credits=authority.checkpoint.credits;

export function compare(dir,runs){
  const emission=read(dir,'emission'),projection=read(dir,'projection');
  const plan=compile(emission);
  assert.deepEqual(projection.plan,plan);
  assert.equal(projection.host,binding.original);
  assert.equal(projection.source,admitted.source[2]);
  for(const k of ['dispatcher','rows'])assert.match(projection[k],/^blake3:[a-f0-9]{64}$/);
  assert.notEqual(projection.source,projection.rows);
  assert.notEqual(projection.host,projection.dispatcher);
  const workspace=capacity(plan.placement);
  const {providers,observations}=read(dir,'rows');
  const {columns}=plan.placement.layout;
  const controlDomain=observations.filter(s=>s.columns<=columns);
  const baseline=assess({providers,observations:controlDomain},runs);
  const {control,candidate}=baseline;
  assert.equal(control,parent.wasmSha256);
  const sizes=new Map();
  let scores=0;
  for(const item of observations){
    const {suffix,width,rows,leaf,columns:n,digest,times}=item;
    const key=identity({suffix,width,rows,leaf});
    assert.equal(n,(sizes.get(key)??0)+1);
    assert.match(digest,/^[a-f0-9]{64}$/);
    assert.equal(times.length,providers.length);
    for(const pair of times)assert(pair.length===2&&pair.every(t=>Number.isFinite(t)&&t>0));
    sizes.set(key,n);
    scores+=n*rows;
  }
  assert.equal(sizes.size,baseline.geometries);
  for(const n of sizes.values())assert.equal(n,plan.placement.width+1);
  const workers=runs.prefill[0].workers;
  assert(Number.isSafeInteger(workers)&&workers>0);
  const seen=new Set();
  const paid=Object.fromEntries(workloads.map(k=>[k,runs[k].map(r=>{
    const key=identity(r);
    assert(!seen.has(key));seen.add(key);
    assert.equal(r.workers,workers);
    assert(!Object.hasOwn(r,'support'));
    partition(r.pins);
    for(const snap of [r.before,r.after]){
      assert(Number.isSafeInteger(snap.free)&&snap.free>=0);
      assert(snap.load.length&&snap.load.every(n=>Number.isFinite(n)&&n>=0));
    }
    return {candidate:r.module===candidate,elapsedMs:r.elapsedMs,wallMs:r.wallMs,readyMs:r.readyMs};
  })]));
  const decision=select(paid);
  assert.equal(decision.promote,baseline.promote);
  assert.deepEqual(decision.observations,baseline.observations);
  for(const p of Object.values(decision.placement))assert.equal(p.relation,plan.relation.price);
  return {control,candidate,scores,workers,workspace,...decision};
}

function protocol(dir){
  const runs=sample(dir),initial=compare(dir,runs);
  const files=sources(['verify.mjs','lower.mjs','domain.mjs','settle.mjs','check.mjs','rows.mjs','measure.sh','confirm.sh',
    '../grid-index/trial.mjs','../scaled/verify.mjs','../joins/promote.mjs'].map(k=>tool+k).concat(
    'bare-metal/context/system/algebra.mjs','prism/obligations/support.mjs','prism/obligations/evaluate.mjs','prism/obligations/demand.mjs'));
  return {action:'create',initialCredits:credits,steps:[
    {id:'compiled',requires:[],payloadKappa:identity({files,emission:read(dir,'emission'),projection:read(dir,'projection')})},
    {id:'comparison',requires:['compiled'],payloadKappa:identity({runs,initial,rows:read(dir,'rows')})},
    {id:'confirmation',requires:['comparison'],payloadKappa:identity({order:workloads.toReversed(),
      require:['independent','combined'],clocks:['elapsedMs','wallMs']})}
  ]};
}

export function evaluate(dir){
  const commitment=check(protocol(dir),read(dir,'protocol'));
  const a=sample(dir),b=sample(join(dir,'confirmation'));
  const all={};
  for(const k of workloads){
    assert.equal(a[k].length,b[k].length);
    all[k]=[...a[k],...b[k]];
  }
  const initial=compare(dir,a),independent=compare(dir,b),combined=compare(dir,all);
  const promote=independent.promote&&combined.promote;
  const {candidate,control}=combined;
  return {commitment,initial,independent,combined,promote,selected:promote?candidate:control};
}

export function plan(dir){
  const selection=evaluate(dir);
  const sample=read(dir,'exposure'),program=read(dir,'meter');
  assert.deepEqual(program,meter().proof);
  assert.match(sample.module,/^[a-f0-9]{64}$/);
  assert(![selection.combined.control,selection.combined.candidate].includes(sample.module));
  assert.equal(sample.workers,selection.combined.workers);
  verifyRun(sample,parent.runs.prefill);
  checkJoins(sample.pins,sample.elapsedMs);
  partition(sample.pins);
  assert.equal(sample.operands,parent.runs.prefill.operands);
  for(const key of ['routeMacs','routeCoefficients','transportColumns','transportProducts'])
    assert.equal(sample.pins[key],parent.runs.prefill.pins[key]);
  const work=execution(sample);
  const steps=[];
  const add=(id,requires,evidence,paths)=>steps.push({id,requires,payloadKappa:identity({evidence,files:sources(paths)})});
  add('prior',[],prior('prism/grid-index'),['prism/grid-index/exposure.json','prism/dispatch/binding.json','prism/quotient/binding.json']);
  add('residence',['prior'],selection.commitment,[tool+'build.sh',tool+'qualify.sh','tools/frontier/verify.mjs',
    'src/prism/execution.mjs','prism/capabilities.json','pages/activations/src/lib.rs','tools/quotient/build.sh']);
  add('execution',['residence'],{sample,program,work},['tools/grid-index/meter.mjs','tools/grid-index/diagnose.sh',
    'tools/grid-index/probe.mjs','tools/prices/demand.mjs','tools/scaled/rows.mjs']);
  add('costs',['residence'],{confirmation:workloads.map(k=>read(dir,'confirmation/'+k)),selection},
    ['tools/probe-browser.mjs','tools/interleave/trial.mjs','tools/scaled/trial.mjs','tools/settle/observe.mjs']);
  add('settle',['execution','costs'],selection.selected,['test/browser-column-domain.test.mjs']);
  return {graph:{action:'create',initialCredits:credits,steps},result:{selection,work}};
}
export function verify(dir){
  const {graph,result}=plan(dir);
  assert.deepEqual(read(dir,'selection'),result);
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  if(mode==='seal'){
    const file=join(dir,'protocol.json');
    assert(!existsSync(file)&&!existsSync(join(dir,'confirmation')));
    const graph=protocol(dir),receipt=await issue(graph);
    console.log(check(graph,receipt));
    writeRecord(file,receipt);
  }else if(mode==='compare'){
    console.log(plan(dir).result);
  }else{
    if(mode==='issue'){
      const {graph,result}=plan(dir),receipt=await issue(graph);
      check(graph,receipt);
      writeRecord(join(dir,'selection.json'),result);
      writeRecord(join(dir,'equivalence.json'),receipt);
    }
    console.log(verify(dir));
  }
}
