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
const stages=read('.local/system/stages.json');
const topology=read('../inputs/operands.json').parameters;
const active=new Set(stages.map(s=>s.layer));
assert.equal(stages.length,topology.layers-topology.predictions,'incomplete state domain');
const portsByStage=stages.map(()=>[]);
const {bindings,page}=read('.local/system/graph.json');
const entries=Object.entries(bindings);
const readyPages=new Set(),projectionPages=new Set();
const expected=[],guarded=[];
let bytes=0,values=0,views=0;
for(const [index,[name,[off,len,tag,n,rows,count,pitch]]] of entries.entries()) {
  const [,layer,role]=/^(?:blk\.(\d+)\.)?(.+)$/.exec(name);
  if(layer!==undefined&&!active.has(Number(layer)))continue;
  const port=role.replace(/\.weight$/,'').replaceAll('.','_');
  if(layer!==undefined)portsByStage[Number(layer)].push(port);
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
// Read the provider's schedule independently of the linker's layout fold.
// The final stage is defined by the complete ordered state domain.
const coordinates=stages.map(({layer,ports,conditional,recurrent},i)=>{
  assert.equal(layer,i,'state index does not match physical order');
  assert.deepEqual(ports,portsByStage[i].sort(),'incomplete stage price');
  assert.equal(conditional,topology.embedding.layers.includes(i),'changed prelude');
  assert.equal(recurrent,topology.recurrent[i],'changed state family');
  return [layer,conditional,recurrent];
});
// Reconstruct contiguous runs from the independent page set, after the
// physical record boundaries and logical port names have been erased.
const extents=[];
for(const i of [...projectionPages].sort((a,b)=>a-b)) {
  const prior=extents.at(-1);
  if(prior&&prior[0]+prior[1]===i)prior[1]++;
  else extents.push([i,1]);
}
extents.sort(([a,x],[b,y])=>y-x||a-b);
if(process.argv[2]==='--extents') {
  console.log(JSON.stringify(extents));
  process.exit(0);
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
  const literal=text('.local/system/stages.rs');
  const tables=text('.local/system/catalog.rs').split('\n').filter(l=>l.startsWith('pub const STAGES:'));
  assert.deepEqual(tables,[literal],'unbound traversal domain');
  const table=literal.match(/=&(\[.*\]);$/)[1].replaceAll('(', '[').replaceAll(')', ']');
  assert.deepEqual(JSON.parse(table),coordinates,'changed physical traversal');
  const rust=text('.local/system/linked.rs');
  const compiled=JSON.parse(rust.match(/static PROJECTION_EXTENTS:.*=&(.+);$/m)[1]
    .replaceAll('(', '[').replaceAll(')', ']'));
  assert.deepEqual(compiled,extents,'changed physical grant order');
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
  const native=file.endsWith('host');
  const operands=[...trace.matchAll(/^OPERANDS required (\d+) resident (\d+) reads (\d+) fills (\d+) io (\d+) verify (\d+) ticks (\d+)$/gm)];
  assert.equal(operands.length,1,'unbound operand readiness');
  const [grant]=operands;
  const [required,resident,reads,fills,io,verify,total]=grant.slice(1).map(Number);
  const capacity=native?Number(trace.match(/^ADMITTED .* pages (\d+)$/m)[1]):projectionPages.size;
  assert.equal(required,projectionPages.size,'incomplete projection domain');
  assert.equal(resident,Math.min(required,capacity));
  assert.equal(fills,native?resident:0);
  assert.ok(io+verify<=total);
  if(!native)assert.equal(io+verify,0);
  const acquired=new Set();
  let transfers=0;
  if(native)for(const [a,n] of extents) {
    if(acquired.size===resident)break;
    transfers++;
    for(let i=a;i<a+n&&acquired.size<resident;i++)acquired.add(i);
  }
  assert.equal(reads,transfers,'nonminimal transfer count');
  const events=[...trace.matchAll(/^BINDINGS active (\d+) guarded (\d+) source_bytes (\d+) view_bytes (\d+) owned_bytes (\d+) fills (\d+) io (\d+) verify (\d+) ticks (\d+)$/gm)];
  assert.equal(events.length,1,'missing or repeated parameter grant');
  const [event]=events;
  const view=native?0:views;
  const fields=event.slice(1).map(Number);
  assert.deepEqual(fields.slice(0,5),[expected.length,guarded.length,bytes,view,values-view]);
  assert.ok(fields.every(Number.isSafeInteger));
  assert.ok(fields[6]+fields[7]<=fields[8],'inconsistent transfer time');
  if(!native)assert.deepEqual(fields.slice(5,8),[0,0,0],'unexpected device reads');
  else assert.equal(fields[5],[...readyPages].filter(i=>!acquired.has(i)).length,
    'duplicated parameter acquisition');
  const observations=[...trace.matchAll(/^PRICING singles (\d+) single_ticks (\d+) runs (\d+) pages (\d+) run_ticks (\d+)$/gm)];
  const deliveries=[...trace.matchAll(/^EXTENTS reads \d+ verified (\d+) /gm)];
  const pricedExtents=[...trace.matchAll(/^DELIVERY extents (\d+) /gm)];
  const schedules=[...trace.matchAll(/^SCHEDULE waves (\d+) reads (\d+) pages (\d+) submissions (\d+)$/gm)];
  assert.equal(pricedExtents.length,observations.length,'unpriced deliveries');
  assert.equal(schedules.length,observations.length,'unpriced requests');
  const costs=[...trace.matchAll(/^TIME ticks \d+ io (\d+) verify (\d+)$/gm)];
  assert.equal(observations.length,deliveries.length,'unmatched tariff');
  if(native||file.endsWith('candidate'))assert.equal(observations.length,1);
  if(!native)assert.equal(costs.length,deliveries.length);
  let physical=0,elapsed=0;
  let prior=[0,0,0,0,0];
  for(const [i,observation] of observations.entries()) {
    const fields=observation.slice(1).map(Number);
    assert.ok(fields.every((n,j)=>Number.isSafeInteger(n)&&n>=prior[j]));
    const [singles,st,runs,pages,rt]=fields;
    // A direct extent has one observation even if descriptor limits
    // split it. A gathered run can span multiple submission waves but
    // contributes one observation after the common verification join.
    const [waves,grouped,covered]=schedules[i].slice(1).map(Number);
    const count=Number(pricedExtents[i][1]);
    const filled=Number(deliveries[i][1]);
    const joins=singles-prior[0]+runs-prior[2]-(count-grouped);
    assert.ok([waves,grouped,covered,count,filled,joins].every(Number.isSafeInteger));
    assert.ok(waves<=grouped&&grouped<=count&&grouped<=covered&&covered<=filled);
    assert.ok(joins>=Number(grouped>0)&&joins<=waves,'inconsistent verification groups');
    assert.ok(filled-covered>=count-grouped,'unbacked direct extent');
    physical+=filled;
    assert.equal(singles+pages,physical,'activation samples mixed into active pricing');
    assert.ok(pages-prior[3]>=2*(runs-prior[2]));
    if(!native) {
      elapsed+=Number(costs[i][1])+Number(costs[i][2]);
      assert.equal(st+rt,elapsed,'unreconciled elapsed ticks');
    }
    prior=fields;
  }
  const first=trace.indexOf('\nADMITTED ');
  const decoder=trace.indexOf('\nDECODER '+model.modelKappa+'\n');
  assert.ok(decoder>=0&&decoder<grant.index&&grant.index<event.index&&event.index<first,'unbound activation order');
  for(const marker of ['READY ','CONTINUATION ','TURN ','prediction ']) {
    const i=trace.indexOf('\n'+marker);
    if(i>=0)assert.ok(first<i,'late readiness');
  }
}
const folder=process.argv[2];
for(const name of ['save','resume','board','corrupt','deferred','pressure','candidate',
                    'reverse/candidate','stream/candidate','stream-reverse/candidate','host','cpu-reverse/host']) {
  const trace=text(folder+'/'+name+'.log');
  verify(trace,name);
  assert.throws(()=>verify(trace.replace(/^OPERANDS .+$/m,''),name));
  assert.throws(()=>verify(trace.replace(/^OPERANDS required \d+/m,'OPERANDS required 0'),name));
  if(trace.includes('PRICING ')&&name.endsWith('host')) {
    assert.throws(()=>verify(trace.replace(/^PRICING singles \d+/m,'PRICING singles '+Number.MAX_SAFE_INTEGER),name));
    // Preserve the page count and total ticks while inventing a price sample.
    assert.throws(()=>verify(trace.replace(/^(PRICING .* runs )(\d+)/m,
      (_,prefix,runs)=>prefix+(Number(runs)+1)),name),/inconsistent verification groups/);
  }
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
