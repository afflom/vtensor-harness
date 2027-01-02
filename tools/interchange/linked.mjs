import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {coordinates} from '../interleave/lower.mjs';
import {linearAt} from '../residual/meter.mjs';
import parent from '../../prism/linear-use/selection.json' with {type:'json'};
import projection from '../../prism/linear-use/projection.json' with {type:'json'};

const read=(dir,file)=>JSON.parse(readFileSync(join(dir,file+'.json')));
const text=dir=>readFileSync(join(dir,'compact.wat'),'utf8');
const field=part=>part.trim().split(/\s+/);
function inspect(wat,stats){
  const sections=wat.trimEnd().split(/(?=^  \(func )/m);
  assert.deepEqual(sections.map(s=>field(s)[1]),parent.sites.map(s=>'$'+s.symbol));
  return sections.map(section=>{
    const [header,...code]=section.split('\n').map(field);
    const symbol=header[1].slice(1);
    const count=op=>code.filter(([key])=>key===op).length;
    const copies=code.flatMap(([op],i)=>{
      if(op!=='memory.copy')return [];
      assert.equal(code[i-1][0],'i32.const');
      return [Number(code[i-1][1])];
    });
    const fills=code.flatMap(([op],i)=>{
      if(op!=='memory.fill')return [];
      assert.equal(code[i-1][0],'i32.const');
      return [Number(code[i-1][1])];
    });
    const result={copies:copies.length,loads:count('v128.load'),stores:count('v128.store'),dots:count('i32x4.dot_i16x8_s')};
    const entry=stats.find(s=>s.symbol===symbol);
    assert.deepEqual(entry,{...result,symbol,module:entry.module});
    const frame=section.match(/global.get (\d+)\s+i32.const (\d+)\s+i32.sub\s+local.tee \d+\s+global.set \1\b/g);
    assert.equal(frame.length,1);
    const bytes=Number(field(frame[0])[3]);
    assert(Number.isSafeInteger(bytes)&&bytes>0);
    return {symbol,frame:bytes,copies,fills,body:identity(section),loads:result.loads,stores:result.stores,dots:result.dots};
  });
}

export function linked(dir){
  const prior='prism/linear-use';
  const {providers}=read(dir,'rows');
  const stats=read(dir,'instructions');
  const select=module=>stats.filter(i=>i.module===module);
  const [original,next]=providers.map(p=>p.module);
  assert.equal(original,parent.decision.selected);
  assert.notEqual(original,next);
  assert.deepEqual(select(original),read(prior,'instructions').filter(r=>r.module===original));
  assert.equal(stats.length,providers.length*parent.sites.length);
  const before=inspect(text(prior),select(original));
  const after=inspect(text(dir),select(next));
  const {groups,lanes,plan}=read(dir,'loan');
  const {bytes}=coordinates();
  const fields=before[0].stores;
  const unit=fields*groups*bytes;
  for(const [i,site] of before.entries()){
    const target=after[i];
    assert.equal(site.body,parent.sites[i].body);
    assert.deepEqual(site.copies,[unit]);
    assert.deepEqual(target.copies,[unit]);
    assert.equal(target.symbol,site.symbol);
    assert(target.dots>site.dots);
  }
  return {before,after,unit,groups,lanes:groups*lanes,capacity:plan.capacity};
}

function measure(rows,trace,{unit,lanes,groups,capacity},arm){
  const {width:strip}=projection.plan.placement;
  assert.equal(trace.providers.length,1);
  assert(!rows.providers.some(p=>p.module===trace.providers[0].module));
  assert.deepEqual(trace.providers[0].stats,rows.providers[arm].stats);
  assert.equal(rows.observations.length,trace.observations.length);
  let copied=0,cases=0,operations=0;
  for(const [i,{times,...input}] of rows.observations.entries()){
    const {bytes,dots,...output}=trace.observations[i];
    assert.deepEqual(output,input);
    const {columns,rows:height,width}=input;
    assert.equal(width%lanes,0);
    const streamed=arm===1&&columns<=capacity;
    const strips=linearAt(columns)||streamed?0:Math.ceil(columns/strip);
    assert.equal(bytes,strips*height*(width/lanes)*unit);
    assert.equal(dots,columns*height*(width/lanes)*groups);
    operations+=dots;
    copied+=bytes;
    cases++;
  }
  return {cases,copied,operations};
}
export function witness(rows,before,after,sites){
  const control=measure(rows,before,sites,0),candidate=measure(rows,after,sites,1);
  assert.equal(candidate.cases,control.cases);
  assert(candidate.copied<control.copied);
  return {control,candidate};
}
if(import.meta.main){
  const dir=process.argv[2],sites=linked(dir);
  console.log(witness(read(dir,'rows'),read(dir,'witness'),read(dir,'target-witness'),sites));
}
