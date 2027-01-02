// Resolve the exact union at each observable barrier. The observer never
// predicts an undisclosed expert and never promotes a page to a proof.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {backing} from '../../prism/obligations/backing.mjs';
import {traffic} from '../../prism/obligations/traffic.mjs';
import {encode,coordinates,read,resolve} from '../incidence/compile.mjs';
import {stalls} from '../residual/pressure.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import atlas from '../../prism/incidence/map.json' with {type:'json'};
import previous from '../../prism/incidence/trace.json' with {type:'json'};

const route=trace=>identity(trace.rows.map(g=>g.map(([id])=>id)));
export const program=backing();

export function change(start,end){
  const delta=(a,b)=>{
    assert(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=0&&a<=b);
    return b-a;
  };
  const cpu={};
  assert.deepEqual(start.cpu.map(p=>p.id).sort(),end.cpu.map(p=>p.id).sort());
  for(const p of start.cpu){
    const matches=end.cpu.filter(x=>x.id===p.id&&x.type===p.type);
    assert(matches.length===1&&matches[0].cpuTime>=p.cpuTime&&p.cpuTime>=0);
    cpu[p.type]=(cpu[p.type]??0)+matches[0].cpuTime-p.cpuTime;
  }
  return {readBytes:delta(start.readBytes,end.readBytes),readChars:delta(start.chars,end.chars),
    cpuSeconds:cpu,pressureMicros:stalls({before:start.pressure,after:end.pressure})};
}

export function project(dir,folder){
  assert.deepEqual(coordinates(folder),atlas);
  const raw=read(dir,'observed'),stream=read(dir,'stream'),trace=encode(raw);
  assert.equal(route(trace),route(previous));
  const {families,results}=resolve(trace,atlas,stream);
  const leaves=families.flatMap(f=>f.leaves);
  const samples=read(dir,'snapshots');
  const [start,visible,end]=samples;
  assert(samples.length===3&&start.index===0&&visible.index>0&&visible.index<end.index&&end.index===trace.rows.length);
  const {page}=start;
  assert(samples.every(s=>s.page===page));
  const maps=samples.map((_,i)=>readFileSync(join(dir,i+'.map')));
  const {size}=pin.volume;
  function stage(i,j){
    const a=samples[i],b=samples[j];
    const active=leaves.filter(l=>l.at>=a.index&&l.at<b.index);
    const parts=spans=>program.partition(spans,size,page,maps[i],maps[j]);
    const demand=parts(active),proof=parts(active.filter(l=>l.proof)),restore=parts(active.filter(l=>!l.proof));
    const total=active.reduce((n,l)=>n+l.end-l.start,0);
    const first=active.reduce((n,l)=>n+(l.proof?l.end-l.start:0),0);
    assert.equal(proof.bytes,first);
    return {...change(a,b),groups:b.index-a.index,visits:active.length,readerBytes:total,
      repeatedBytes:total-first,demand,proof,restore,
      image:parts([{start:0,end:size}])};
  }
  const whole=stage(0,2),first=stage(0,1),rest=stage(1,2);
  const {key,resolve:price}=traffic(),ledger=price(raw.costs);
  assert.equal(whole.readerBytes,stream.localBytes);
  assert.equal(whole.repeatedBytes,ledger.rereadBytes);
  const work={};
  for(const k of ['operandPins','operandDrains','rankDisplacedBytes','rankClaimBytes','rankReleaseBytes',
    'poolRetiredBytes','poolLiveBytes','rankSourceBytesAvoided','hashMicros','transportWaitMicros','waitMicros',
    'poolPlanMicros','operandPlaceMicros','rankPlanningMicros']){
    const v=raw.costs[k];
    assert(Number.isSafeInteger(v)&&v>=0,k);
    work[k]=v;
  }
  return {route:route(trace),map:identity(atlas),placement:program.key,traffic:key,
    page,observationMs:samples.map(s=>s.probeMs),stream,ledger,work,counts:trace.counts,
    execution:results.execution,first,rest,whole};
}
if(import.meta.main){
  const [dir,folder,file]=process.argv.slice(2);
  const record=project(dir,folder);
  writeRecord(file,record);
  console.log(record.whole);
}
