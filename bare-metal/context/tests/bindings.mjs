// Rebuild binding times from the numerical consumers themselves. Do not
// import the scheduler, its port-use index, or its numerical layout reader.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {resolveProjection} from '../system/projections.mjs';

const text=name=>fs.readFileSync(name,'utf8');
const read=name=>JSON.parse(text(name));
const {plans,relations}=await resolveProjection(resolve(process.env.HARNESS||'../..'));
const model=read(process.argv[2]==='--coverage'?process.argv[3]:'system/decoder.json').admission.prismModel;
const {representations,relations:admitted}=model.facets.desiredState.execution;
assert.deepEqual(admitted,relations);
const fixed=new Set();
for(const plan of Object.values(plans)) {
  for(const node of plan.plan) {
    const op=JSON.parse(node.meaning).primitive;
    for(const port of plan.ports) {
      if(!node.sources.includes(port.key)||op==='lookup'||op==='dot')continue;
      assert.ok(['conv','rms','mul','add','poolKeys'].includes(op)&&!node.select);
      fixed.add(port.role);
    }
  }
}
const active=new Set(read('.local/system/stages.json').map(s=>s.layer));
const {bindings,page}=read('.local/system/graph.json');
const entries=Object.entries(bindings);
const readyPages=new Set(),projectionPages=new Set();
const expected=[],guarded=[];
let bytes=0,values=0,views=0;
for(const [index,[name,[off,len,tag,n,rows,count,pitch]]] of entries.entries()) {
  const [,layer,role]=/^(?:blk\.(\d+)\.)?(.+)$/.exec(name);
  if(layer!==undefined&&!active.has(Number(layer)))continue;
  const port=role.replace(/\.weight$/,'').replaceAll('.','_');
  if(relations.conditional.includes(port)) {
    if(fixed.has(role))guarded.push(index);
    continue;
  }
  if(relations.groups.routed.includes(port))continue;
  assert.ok(count===1&&!pitch);
  const pages=fixed.has(role)?readyPages:projectionPages;
  for(let i=Math.floor(off/page);i<Math.ceil((off+len)/page);i++)pages.add(i);
  if(!fixed.has(role))continue;
  const spec=representations.tables[tag];
  const scalar=spec.value[0]==='f32'&&spec.order.length===0&&spec.fields.length===1
    &&spec.fields[0][0]===spec.value[1]&&spec.fields[0][1]===32&&off%4===0;
  if(scalar) {
    assert.equal(len,n*rows*4);
    views+=len;
  }
  expected.push([index,scalar]);
  bytes+=len;
  values+=n*rows*4;
}
if(process.argv[2]==='--pages') {
  console.log(JSON.stringify([...readyPages].sort((a,b)=>a-b)));
  process.exit(0);
}
if(process.argv[2]==='--coverage') {
  console.log(JSON.stringify({mapped:new Set([...projectionPages,...readyPages]).size,
    projections:projectionPages.size,active:expected.length,guarded:guarded.length,bytes,views,owned:values-views}));
  process.exit(0);
}
expected.sort(([a],[b])=>entries[a][1][0]-entries[b][1][0]);
if(process.argv.includes('--linked')) {
  const rust=text('.local/system/linked.rs');
  const actual=JSON.parse(rust.match(/^static AT_ACTIVATION:.*=&(.+);$/m)[1]
      .replaceAll('(', '[').replaceAll(')', ']'));
  assert.deepEqual(actual,expected,'changed activation coordinates');
  const index=JSON.parse(rust.match(/^static PARAMETERS:.*=&(.+);$/m)[1]
      .replaceAll('None','null').replace(/Some\((\d+)\)/g,'$1'));
  const slots=Array(Object.keys(bindings).length).fill(null);
  [...expected.map(([i])=>i),...guarded].forEach((i,s)=>slots[i]=s);
  assert.deepEqual(index,slots,'changed parameter slot');
}

function verify(trace,file) {
  const native=file==='host';
  const events=[...trace.matchAll(/^BINDINGS active (\d+) guarded (\d+) source_bytes (\d+) view_bytes (\d+) owned_bytes (\d+) fills (\d+) io (\d+) verify (\d+) ticks (\d+)$/gm)];
  assert.equal(events.length,1,'missing or repeated parameter grant');
  const [event]=events;
  const view=native?0:views;
  const fields=event.slice(1).map(Number);
  assert.deepEqual(fields.slice(0,5),[expected.length,guarded.length,bytes,view,values-view]);
  assert.ok(fields.every(Number.isSafeInteger));
  assert.ok(fields[6]+fields[7]<=fields[8],'inconsistent transfer time');
  if(!native)assert.deepEqual(fields.slice(5,8),[0,0,0],'unexpected device reads');
  const first=trace.indexOf('\nADMITTED ');
  const decoder=trace.indexOf('\nDECODER '+model.modelKappa+'\n');
  assert.ok(decoder>=0&&decoder<event.index&&event.index<first,'unbound activation order');
  for(const marker of ['READY ','CONTINUATION ','TURN ','prediction ']) {
    const i=trace.indexOf('\n'+marker);
    if(i>=0)assert.ok(first<i,'late readiness');
  }
}
const folder=process.argv[2];
for(const name of ['save','resume','board','corrupt','deferred','pressure','candidate',
                    'reverse/candidate','stream/candidate','host']) {
  const trace=text(folder+'/'+name+'.log');
  verify(trace,name);
  const next=trace.replace(/^BINDINGS .+$/m,'');
  assert.throws(()=>verify(next+'\n'+trace.match(/^BINDINGS .+$/m)[0],name));
  if(name.endsWith('candidate')) {
    const control=text(folder+'/'+name.replace('candidate','previous')+'.log');
    const source=t=>Number(t.match(/^TABLE source_bytes (\d+)/m)[1]);
    const startup=t=>Number(t.match(/^BINDINGS .* source_bytes (\d+)/m)?.[1]??0);
    assert.equal(source(trace)+startup(trace),source(control)+startup(control),
      'dropped or duplicated parameter demand');
  }
  assert.throws(()=>verify(trace.replace(/^BINDINGS .+$/m,''),name));
  assert.throws(()=>verify(trace.replace(/source_bytes \d+/,'source_bytes '+(bytes+1)),name));
}
console.log('Verified',expected.length,'activation bindings,',guarded.length,'guarded and',views,'direct bytes');
