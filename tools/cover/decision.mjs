// The physical alternative changes loading. Price both dependency completion
// and the complete fresh request. The inference-only interval, memory, work,
// and transport remain observable and never buy a slower critical path.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,writeRecord} from '../qualify-flows.mjs';
import {quote} from '../column-domain/settle.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {validate} from '../port-overlap/confirm.mjs';
import {verifyCover} from './compile.mjs';
import reference from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import authority from '../../prism/visit-price/equivalence.json' with {type:'json'};
import directory from '../../prism/loader/catalog.json' with {type:'json'};
export const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const sources=['volume','shards'];
const clocks=['readyMs','wallMs'];
export function runs(dir,phase){
  const first=phase==='initial'?sources:sources.toReversed();
  return Object.fromEntries(first.map((source,k)=>{
    const order=k?['candidate','control']:['control','candidate'];
    return [source,[...order,...order.toReversed()].map((arm,i)=>{
      const row=read(dir,phase+'-'+source+'-'+i);
      assert.equal(row.arm,arm);
      assert.equal(row.task,'prefill');
      assert.equal(row.volume,source==='volume');
      return row;
    })];
  }));
}
export function bind(record,seal){
  const binding={...reference.binding,fixedProof:seal.key,
    coverBytes:Math.ceil(seal.binding.coordinates/(8*Uint8Array.BYTES_PER_ELEMENT))};
  assert.deepEqual({...record,modules:reference.binding.modules},binding);
  assert.deepEqual(Object.keys(record.modules).sort(),Object.keys(binding.modules).sort());
  for(const [key,value] of Object.entries(record.modules)){
    if(['startup','weight-reader'].includes(key)){
      assert.match(value,/^blake3:[a-f0-9]{64}$/);
      assert.notEqual(value,binding.modules[key]);
    }else assert.equal(value,binding.modules[key]);
  }
}
export function assess(groups,record,seal){
  bind(record,seal);
  const seen=new Set(),observations=[],prices={},account={};
  const base=groups.volume[0];
  const control=groups.volume.find(r=>r.arm==='control');
  for(const source of sources){
    const rows=groups[source],workload=source;
    for(const r of rows){
      const k=identity(r);
      assert(!seen.has(k),'Repeated browser observation');
      seen.add(k);
      assert.equal(r.task,'prefill');
      assert.equal(r.volume,source==='volume');
      assert(['candidate','control'].includes(r.arm));
      const candidate=r.arm==='candidate';
      assert.equal(r.binding,identity(candidate?record:reference.binding));
      assert.equal(r.preflight,candidate?seal.binding.preflight:seal.binding.source);
      assert.equal(r.preflight+r.joint,seal.binding.source);
      assert.equal(r.verificationBytes,control.verificationBytes+(candidate?record.coverBytes:0));
      assert.equal(r.loaderBytes,directory.delivered);
      assert.equal(r.unconfirmed,0);
      for(const key of ['scores','usage'])assert.deepEqual(r[key],reference.runs.prefill[key]);
      for(const key of ['sourceBytes','transportPeakBytes','leafReads','workers']){
        assert(Number.isSafeInteger(r[key])&&r[key]>0);
        assert.equal(r[key],base[key]);
      }
      for(const key of ['routeMacs','routeCoefficients','transportColumns','proofJobs']){
        assert(Number.isSafeInteger(r.counters[key])&&r.counters[key]>0);
        assert.equal(r.counters[key],base.counters[key]);
      }
      for(const key of ['transportWaitMicros','transportLeadMicros','operandPlaceMicros','operandEarlyBytes',
        'poolCapacityBytes','poolPeakBytes','hashMicros','waitMicros'])
        assert(Number.isSafeInteger(r.counters[key])&&r.counters[key]>=0);
      assert(r.counters.poolPeakBytes<=r.counters.poolCapacityBytes);
      assert(r.runtimePeakBytes>=r.verificationBytes);
      for(const key of ['mountMs','verifyMs','loadMs','readyMs','elapsedMs','wallMs'])
        assert(Number.isFinite(r[key])&&r[key]>0);
      assert(r.mountMs+r.verifyMs+r.loadMs<=r.readyMs);
      for(const p of [r.before,r.after]){
        assert(p.load.length&&p.load.every(n=>Number.isFinite(n)&&n>=0));
        assert(Number.isSafeInteger(p.freeBytes)&&p.freeBytes>=0);
      }
    }
    const price=prices[source]=quote(rows.map(r=>({...r,candidate:r.arm==='candidate'})));
    const pairs=rows.length/2;
    const mean=(arm,key)=>rows.filter(r=>r.arm===arm).reduce((n,r)=>n+r[key],0)/pairs;
    for(const clock of clocks)
      observations.push({workload,clock,pairs,control:mean('control',clock),candidate:mean('candidate',clock)});
    account[source]=Object.fromEntries(['control','candidate'].map(arm=>[arm,
      Object.fromEntries(['verifyMs','loadMs','elapsedMs','runtimePeakBytes','transportPeakBytes','verificationBytes']
        .map(key=>[key,mean(arm,key)]))]));
    assert.equal(price.less,mean('candidate','wallMs')<mean('control','wallMs'));
  }
  return {observations,prices,account};
}
export function decide(original,reverse,record,seal){
  const combined=Object.fromEntries(sources.map(k=>[k,[...original[k],...reverse[k]]]));
  const independent=assess(reverse,record,seal),pooled=assess(combined,record,seal);
  const checks={independent:independent.observations,combined:pooled.observations};
  for(const [source,rows] of Object.entries(combined)){
    for(let i=0;i<rows.length;i+=2){
      const rest=rows.filter((_,index)=>index!==i&&index!==i+1);
      checks[source+'-without-'+i/2]=assess({...combined,[source]:rest},record,seal)
        .observations.filter(r=>r.workload===source);
    }
  }
  const gate=compileGate(checks)(checks);
  return {independent,pooled,gate,checks};
}
export function protocol(dir){
  const seal=read(dir,'cover'),layout=read(dir,'layout'),record=read(dir,'binding');
  verifyCover(layout,seal);
  const initial=runs(dir,'initial');
  const price=assess(initial,record,seal);
  const files=['prism/obligations/cover.mjs','prism/obligations/resolution.mjs','tools/column-domain/settle.mjs',
    'tools/column-domain/resolve.mjs','tools/probe-browser.mjs',
    ...['layout.mjs','compile.mjs','barrier.mjs','site.mjs','trial.mjs','run.sh','decision.mjs'].map(v=>'tools/cover/'+v)];
  return validate({action:'create',initialCredits:authority.checkpoint.credits,steps:[
    {id:'original',requires:[],payloadKappa:identity({initial,price,record,seal,layout})},
    {id:'reverse',requires:['original'],payloadKappa:identity({files:files.map(p=>[p,identity(readFileSync(p,'utf8'))]),
      order:sources.toReversed(),arms:Object.fromEntries(sources.map(s=>[s,initial[s].map(r=>r.arm==='control'?'candidate':'control')]))})},
    {id:'confirmation',requires:['reverse'],payloadKappa:identity({require:['independent','combined'],clocks,
      sensitivity:'omit each adjacent pair'})}
  ]});
}
export function bound(dir){
  const g=protocol(dir);
  assert.deepEqual(g,read(dir,'protocol-graph'));
  return check(g,read(dir,'protocol'));
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  if(mode==='prepare')writeRecord(join(dir,'protocol-graph.json'),protocol(dir));
  else{
    console.log(bound(dir));
    if(mode==='evaluate'){
      const result=decide(runs(dir,'initial'),runs(dir,'confirm'),read(dir,'binding'),read(dir,'cover'));
      writeRecord(join(dir,'decision.json'),result);
      console.log(result.gate,result.pooled.observations);
    }
  }
}
