import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,writeRecord} from '../qualify-flows.mjs';
import {inputs,observe,read,tasks} from '../residual/compare.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {select} from '../column-domain/settle.mjs';
import {envelope} from '../visit-price/receipt.mjs';
import {lower} from './lower.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};
import authority from '../../prism/visit-price/equivalence.json' with {type:'json'};
const {validate}=await import('../port-overlap/confirm.mjs');
const {sensitivity}=await import('../visit-price/observe.mjs');
const {meter,histogram}=await import('../residual/meter.mjs');
const {scales,verifyExposure}=await import('../linear-use/verify.mjs');

const sample=dir=>Object.fromEntries(tasks.map(k=>[k,read(dir,k)]));
const previous=k=>read('prism/linear-use',k);
const source=()=>identity(inputs(['prism/obligations/zip.mjs','prism/obligations/support.mjs',
  'test/browser-zip.test.mjs',...['zip/qualify.sh','zip/run.sh','zip/lower.mjs','zip/verify.mjs',
  'linear-use/lower.mjs','linear-use/verify.mjs','linear-use/inspect.sh','grid-sign/build.sh',
  'grid-sign/qualify.sh','grid-sign/measure.sh','column-domain/resolve.mjs','column-domain/settle.mjs',
  'residual/diagnose.sh','residual/observe.mjs','residual/meter.mjs',
  'residual/bind.mjs','residual/compare.mjs','residual/scales.mjs','visit-price/observe.mjs',
  'port-overlap/confirm.mjs','visit-price/receipt.mjs'].map(f=>'tools/'+f)]));

// Compare static sites on the final linked functions. Native code may spill
// WASM locals. This proof makes no assertion about registers or CPU traffic.
export function inspect(wat,sites,proof){
  const bodies=wat.trimEnd().split(/(?=^  \(func )/m);
  const byName=new Map(sites.map(s=>[s.symbol,s]));
  const frames={};
  for(const body of bodies){
    const [[,symbol],...code]=body.trim().split('\n').map(line=>line.trim().split(/\s+/));
    const name=symbol.slice(1);
    const expected=byName.get(name);
    assert(byName.delete(name));
    const count=op=>code.filter(([key])=>key===op).length;
    const sites={copies:count('memory.copy'),stores:count('v128.store'),loads:count('v128.load'),
      dots:count('i32x4.dot_i16x8_s')};
    assert.deepEqual({...sites,symbol:name,module:expected.module},expected);
    assert.deepEqual(sites,{copies:0,stores:0,loads:0,dots:proof.ordinals.length+1});
    for(const [op,name] of code)if(op.startsWith('call'))assert(name.includes('core::panicking::'));
    const stack=code.findIndex(([op],i)=>op==='i32.const'&&code[i-1]?.[0]==='global.get'&&code[i+1]?.[0]==='i32.sub');
    assert(stack>=0);
    // The last group of dot sites belongs to one common column loop.
    const dots=code.flatMap(([op],i)=>op==='i32x4.dot_i16x8_s'?[i]:[]);
    const begin=code.findLastIndex(([op],i)=>op==='loop'&&i<dots[1]);
    const end=code.findIndex(([op],i)=>op==='end'&&i>begin);
    assert(begin>dots[0]&&end>dots.at(-1));
    const columns=code.slice(begin+1,end);
    assert(!columns.some(([op])=>['loop','if','block','br','call'].includes(op)));
    const widening=([op])=>/^i16x8\.extend_(low|high)_i8x16_s$/.test(op);
    assert(!columns.some(widening));
    const widened=code.slice(dots[0]+1,begin).filter(widening).length;
    const laneLoads=columns.flatMap(([op])=>op.match(/^v128\.load8x(\d+)_s$/)?.slice(1).map(Number)??[]);
    const activation=laneLoads.length;
    assert.equal(activation,widened);
    assert.equal(laneLoads.reduce((sum,n)=>sum+n,0),projection.linear.lanes*proof.ordinals.length);
    frames[name]={widened,activation,stackBytes:Number(code[stack][1]),locals:code.find(([op])=>op==='(local')
      .filter(v=>v.startsWith('v128')).length};
  }
  assert.equal(byName.size,0);
  return frames;
}
export function numerical(dir){
  const proof=lower(read(dir,'emission')).proof;
  assert.deepEqual(proof,lower().proof);
  assert.deepEqual(proof,read(dir,'zip'));
  assert.deepEqual(read(dir,'projection'),projection);
  const rows=read(dir,'rows');
  const strip=({times,...r})=>r;
  assert.deepEqual(rows.observations.map(strip),previous('rows').observations.map(strip));
  const one=read(dir,'scales'),many=read(dir,'shared');
  const limits=scales(rows,one);
  assert.deepEqual(scales(rows,many),limits);
  many.observations.forEach((r,i)=>{
    assert(r.count>1);
    assert.notEqual(r.digest,one.observations[i].digest);
  });
  const [control,candidate]=rows.providers.map(p=>p.module);
  const sites=read(dir,'instructions');
  const before=previous('instructions').filter(s=>s.module===control);
  const after=sites.filter(s=>s.module===candidate);
  assert.deepEqual(sites,[...before,...after]);
  assert.deepEqual(after.map(s=>s.symbol),before.map(s=>s.symbol));
  const wat=readFileSync(join(dir,'compact.wat'),'utf8');
  const frames=inspect(wat,after,proof);
  const scores=rows.observations.reduce((n,r)=>n+r.columns*r.rows,0);
  const byGeometry={};
  const isolated=rows.observations.reduce((acc,{columns,times})=>{
    const key=columns===1?'single':'shared';
    for(const [i,pair] of times.entries())for(const ms of pair)acc[key][i]+=ms;
    return acc;
  },{single:[0,0],shared:[0,0]});
  for(const {columns,width,rows:height,suffix,times} of rows.observations){
    if(columns===1)continue;
    const key=[suffix,width,height].join('/');
    const row=byGeometry[key]??={sums:[0,0],faster:0,widths:0};
    const [a,b]=times.map(pair=>pair.reduce((n,v)=>n+v,0));
    row.sums[0]+=a;row.sums[1]+=b;row.widths++;if(b<a)row.faster++;
  }
  return {control,candidate,frames,sites,scores,limits,isolated,byGeometry,
    evidence:identity({proof,rows,one,many,wat:identity(wat)})};
}
export function protocol(dir){
  const runs=sample(dir),initial=observe(dir,runs);
  const steps=[
    {id:'original',requires:[],payloadKappa:identity({runs,initial,proof:numerical(dir)})},
    {id:'reverse',requires:['original'],payloadKappa:identity({source:source(),order:tasks.toReversed()})},
    {id:'confirmation',requires:['reverse'],payloadKappa:identity({require:['independent','combined'],
      clocks:['elapsedMs','wallMs'],sensitivity:'omit each adjacent pair'})}
  ];
  return validate({action:'create',initialCredits:authority.checkpoint.credits,steps});
}

export function decide({numerics,initial,independent}){
  const {control,candidate}=numerics;
  assert.equal(control,previous('lifecycle').wasmSha256);
  assert.notEqual(candidate,control);
  const combined=Object.fromEntries(tasks.map(k=>{
    const first=initial[k],second=independent[k];
    assert.equal(first.length,second.length);
    assert.deepEqual(first.map(r=>r.candidate),second.map(r=>r.candidate));
    return [k,[...first,...second]];
  }));
  const checks={independent:select(independent).observations,combined:select(combined).observations};
  for(const [k,groups] of Object.entries(sensitivity(combined)))
    groups.forEach((group,i)=>checks[k+'-without-'+i]=group);
  const gate=compileGate(checks)(checks);
  return {checks,gate,selected:gate.eligible?candidate:control};
}
export function evaluate(dir){
  const numerics=numerical(dir);
  const result={numerics};
  for(const [key,path] of [['initial',dir],['independent',join(dir,'confirmation')]]){
    const runs=sample(path);
    const admission=observe(dir,runs);
    for(const k of ['control','candidate','scores'])assert.equal(admission[k],numerics[k]);
    result[key]=Object.fromEntries(tasks.map(k=>[k,runs[k].map(r=>({
      candidate:r.module===numerics.candidate,elapsedMs:r.elapsedMs,readyMs:r.readyMs,wallMs:r.wallMs,
      workers:r.workers,sourceBytes:r.sourceBytes,logicalMacs:r.pins.routeMacs,
      runtimePeakBytes:r.runtimePeakBytes,transportPeakBytes:r.transportPeakBytes,record:identity(r)
    }))]));
  }
  const combined=Object.fromEntries(tasks.map(k=>[k,[...read(dir,k),...read(join(dir,'confirmation'),k)]]));
  const checked=observe(dir,combined);
  assert.deepEqual(checked.observations,decide(result).checks.combined);
  const measurements=read(dir,'meter');
  assert.deepEqual(measurements,meter().proof);
  const {groups,lanes}=projection.linear;
  const traces=Object.fromEntries(tasks.map(k=>[k,read(dir,'exposure-'+k)]));
  const samples=Object.fromEntries(tasks.map(k=>[k,histogram(traces[k],groups*lanes).sample]));
  const observed=verifyExposure(samples,checked);
  const summarize=({sharedBlocks,linearBlocks,totals,demand})=>({
    sharedBlocks,linearBlocks,sharedProducts:totals.products.shared,
    executedProducts:demand.executedProducts,calibrationReplay:demand.replayedProducts
  });
  result.exposure={evidence:identity({measurements,traces}),workloads:Object.fromEntries(tasks.map(k=>[k,{
    control:summarize(previous('selection').observed[k]),candidate:summarize(observed[k])
  }]))};
  return result;
}
export function plan(dir,result){
  const fresh=check(validate(read(dir,'protocol-graph')),read(dir,'protocol'));
  const {proof}=lower();
  const decision=decide(result);
  return envelope({source:source(),provider:identity({projection,proof}),frontier:proof.producer,
    capacity:identity(result.numerics.frames),visits:proof.fold,dispatch:identity(result.numerics),
    lifecycle:identity({proof,bounds:projection.linear.bounds,observed:result.exposure}),fresh,
    comparison:identity(result),delivery:identity(decision)});
}
export function replay(dir){
  const graph=plan(dir,read(dir,'summary'));
  assert.deepEqual(graph,read(dir,'graph'));
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  if(mode==='prepare'){
    assert(!existsSync(join(dir,'confirmation'))&&!existsSync(join(dir,'protocol.json')));
    writeRecord(join(dir,'protocol-graph.json'),protocol(dir));
  }else if(mode==='admit')console.log(check(protocol(dir),read(dir,'protocol')));
  else if(mode==='compare'){
    const result=evaluate(dir);
    writeRecord(join(dir,'summary.json'),result);
    writeRecord(join(dir,'graph.json'),plan(dir,result));
    console.log(decide(result).checks.combined);
  }else{
    if(mode==='replay'){
      assert.deepEqual(evaluate(dir),read(dir,'summary'));
      assert.deepEqual(protocol(dir),read(dir,'protocol-graph'));
    }
    console.log(replay(dir));
  }
}
