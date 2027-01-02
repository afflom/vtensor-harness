// Measure the physical benefit of perfect temporal information. A closed
// graph never qualifies a live browser, regardless of the measured clocks.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {profile,project} from './lower.mjs';
import {compiled} from '../debt/lower.mjs';
import {hash} from '../pins/lower.mjs';
import {retained,boundary} from './evidence.mjs';
import {capacity} from './capacity.mjs';
import {finalUse} from '../../prism/obligations/final-use.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
const {preflight}=await import('../platform/review.mjs');
const {graph,read,sources}=await import('../headers/verify.mjs');
const {phases,clocks}=await import('../proof-owner/protocol.mjs');
const {audit}=await import('../proof-owner/verify.mjs');
const history='prism/continuity-bound/initial';
const files=['prism/obligations/final-use.mjs','test/browser-final-use.test.mjs',
  'tools/platform/review.mjs','tools/debt/bound.mjs','tools/proof-owner/verify.mjs',
  'tools/coefficient-grant/probe.mjs','tools/grid-translation/probe.mjs','tools/occupancy/probe.mjs',
  'tools/cover/trial.mjs','tools/probe-browser.mjs',
  ...['capacity.mjs','consumer.mjs','lower.mjs','trial.mjs','qualify.sh','verify.mjs'].map(f=>'tools/continuity-bound/'+f)];

async function receipt(dir,name,plan,publish){
  const path=join(dir,name+'.json');
  if(publish){
    assert(!existsSync(path));
    const result=await issue(plan);
    check(plan,result);
    writeRecord(path,result);
  }
  return check(plan,read(dir,name));
}

export function constraints(row,model,owner){
  const {arm,counters:c}=row;
  const account=audit(row,arm,'stream',owner);
  assert.equal(c.transportProducts,model.visits);
  assert.equal(c.proofJobs,model.operands);
  assert.equal(c.localUniqueBytes,model.distinct);
  assert(c.poolReservedPeakBytes>=c.poolPeakBytes);
  if(arm==='candidate'){
    assert.equal(c.rankClaimBytes,0);
    assert.equal(c.localBytes,model.distinct);
    assert.equal(row.leafReads,model.operands);
    assert.equal(c.poolRetiredBytes,0);
    assert.equal(c.poolPeakBytes,model.peak);
    assert.equal(c.poolReservedPeakBytes,model.reserved);
    assert(c.poolReservedPeakBytes<=c.poolCapacityBytes);
  }
  return {arm,...account,repeat:c.localBytes-c.localUniqueBytes,
    poolLivePeak:c.poolPeakBytes,poolReservedPeak:c.poolReservedPeakBytes,capacity:c.poolCapacityBytes};
}
async function evaluate(dir,action,published){
  const admission=await preflight(published);
  const demand=profile(),owner=read(dir,'owner');
  assert(admission.trial.current);
  assert.deepEqual(owner.base,prior.worker);
  assert.equal(owner.wasm,prior.wasmSha256);
  assert.equal(owner.program,finalUse().program);
  assert.equal(owner.profile,identity(demand));
  assert.equal(owner.worker.modelKappa,prior.worker.modelKappa);
  for(const id of ['workerSha256','moduleSha256']){
    assert.match(owner.worker[id],/^[a-f0-9]{64}$/);
    assert.notEqual(owner.worker[id],owner.base[id]);
  }
  const code=await compiled(project(demand));
  const events=JSON.parse(gunzipSync(readFileSync('prism/debt/events.json.gz')));
  const model=retained(events),historical=capacity(events);
  const original=read(history,'sources');
  const actual=sources(files);
  assert.deepEqual(original.map(([file])=>file),files);
  // The measurement and its lowering are immutable. Only the qualification
  // driver and the verifier changed to record and audit the failed forecast.
  const review=new Set(['tools/continuity-bound/qualify.sh','tools/continuity-bound/verify.mjs']);
  assert.deepEqual(original.filter(([f])=>!review.has(f)),actual.filter(([f])=>!review.has(f)));
  assert.deepEqual(owner,read(history,'owner'));
  for(const k of ['distinct','operands','demand'])assert.equal(model[k],admission.offlineOnly[k]);
  assert(model.reserved<=admission.offlineOnly.peak);
  const inputs=graph([
    ['platform',[],{admission,sources:original}],
    ['temporal',['platform'],{model:historical,profile:owner.profile,program:owner.program}],
    ['binding',['temporal'],{owner,prelude:hash(code)}],
    ['comparison',['binding'],{phases,clocks:clocks.stream,task:'stream',release:false}]
  ]);
  const initial=check(inputs,read(history,'protocol'));
  const rows=[],ledger=[],timings={};
  for(const [phase,order] of Object.entries(phases))for(const arm of order){
    const row=read(history,phase+'-'+arm);
    assert.equal(row.arm,arm);
    ledger.push(constraints(row,model,owner));
    rows.push({phase,...row,afterFirstMs:row.elapsedMs-row.firstMs});
  }
  for(const phase of [...Object.keys(phases),'combined']){
    const block=rows.filter(r=>phase==='combined'||phase===r.phase);
    timings[phase]=clocks.stream.map(clock=>{
      const mean=arm=>block.filter(r=>r.arm===arm).reduce((v,r)=>v+r[clock],0)/(block.length/2);
      return {workload:'stream',clock,pairs:block.length/2,control:mean('control'),candidate:mean('candidate')};
    });
  }
  // The initial latency comparison stays exploratory. The correction is
  // tested prospectively on fresh launches with route capture, never used
  // to replace a failed clock or authorize a new release.
  const errors=ledger.filter(r=>r.arm==='candidate').map(r=>r.poolReservedPeak-historical.reserved);
  assert(errors.every(n=>n!==0));
  const discovery={historical,errors,ledger,timings,clocks:compileGate(timings)(timings)};
  const arms=[...new Set(Object.values(phases).flat())];
  const next=graph([
    ['initial',[],{initial,rows,discovery}],
    ['revision',['initial'],{model,owner,files:actual,checks:sources([
      'tools/continuity-bound/observe.mjs','tools/continuity-bound/evidence.mjs',
      'test/browser-temporal.test.mjs','tools/incidence/compile.mjs'])}],
    ['audit',['revision'],{arms,required:['ordered addresses','first content','last content','physical peak'],release:false}]
  ]);
  if(action==='commit')for(const arm of arms)assert(!existsSync(join(dir,arm+'.json')));
  const protocol=await receipt(dir,'protocol',next,action==='commit');
  if(action==='commit')return protocol;
  const runs={},verified={};
  for(const arm of arms){
    const observed=read(dir,arm);
    assert.equal(observed.row.arm,arm);
    runs[arm]=observed;
    verified[arm]={account:constraints(observed.row,model,owner),...boundary(events,observed)};
  }
  const decision={model,discovery,verified,missing:['causally disclosed last use on unfamiliar demand'],selected:prior.worker};
  const outputs=graph([
    ['protocol',[],protocol],['execution',['protocol'],runs],
    ['custody',['execution'],verified],['selection',['custody','execution'],decision]
  ]);
  const result=await receipt(dir,'equivalence',outputs,action==='issue');
  if(action==='issue')writeRecord(join(dir,'decision.json'),decision);
  assert.deepEqual(decision,read(dir,'decision'));
  return {result,admission,decision};
}
export async function verify(dir,action){
  const record=await evaluate(dir,action);
  return action==='commit'?record:record.result;
}
// Feed the verified residual back to public review without paying for a
// second traversal of the shell, platform and historical comparison.
export async function review(published){
  const {admission,result,decision}=await evaluate('prism/continuity-bound',undefined,published);
  assert.deepEqual(published('prism/continuity-bound/decision.json'),decision);
  const {model,discovery,verified,missing}=decision;
  const observations=Object.fromEntries(Object.entries(verified).map(([k,{first,after}])=>[k,{first,after}]));
  return {...admission,closedOnly:{result,model,missing,errors:discovery.errors,
    clocks:discovery.timings.combined,observations}};
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
