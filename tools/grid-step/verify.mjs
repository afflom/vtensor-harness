// The public graph seals the private launch records. Replaying the two
// executions requires the corresponding local model volume.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync,readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {check,writeRecord} from '../qualify-flows.mjs';
import {inputs,observe,read,tasks} from '../residual/compare.mjs';
import {price,meter} from '../affine-dot/prices.mjs';
import {envelope,validate} from '../visit-price/receipt.mjs';
import {linked as inspect} from './linked.mjs';
import {intake as lease} from './intake.mjs';
import {lower} from './lower.mjs';
import {verify as oracle} from './check.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};
const {validate:protocolEnvelope}=await import('../port-overlap/confirm.mjs');
const {scales}=await import('../linear-use/verify.mjs');
const sample=dir=>Object.fromEntries(tasks.map(k=>[k,read(dir,k)]));
const source=()=>identity(inputs(['prism/obligations/grid-step.mjs','prism/obligations/support.mjs',
  'prism/obligations/evaluate.mjs','prism/obligations/resolution.mjs','bare-metal/context/system/algebra.mjs',
  'prism/obligations/affine-dot.mjs','test/browser-grid-step.test.mjs','test/browser-grid-step-receipt.test.mjs',...['qualify.sh','report.mjs','image.mjs','check.mjs','build.sh','measure.sh','confirm.sh','lower.mjs','verify.mjs',
    '../affine-dot/prices.mjs','../affine-dot/lower.mjs','intake.mjs','producer.mjs','linked.mjs','../scaled/lower.mjs','../linear-use/lower.mjs','../linear-use/verify.mjs','../grid-index/lower.mjs','../column-domain/resolve.mjs',
    '../lanes/browser.sh','../linear-use/inspect.sh','../column-domain/measure.sh','../linear-use/measure.sh',
    '../grid-index/confirm.sh','../column-domain/settle.mjs','../residual/bind.mjs','../residual/compare.mjs','../residual/control.sh',
    '../visit-price/observe.mjs','../port-overlap/confirm.mjs','../visit-price/receipt.mjs'].map(f=>'tools/grid-step/'+f)]));
export function numerical(dir){
  const emission=read(dir,'emission');
  assert.deepEqual(lower(emission).proof,lower().proof);
  assert.deepEqual(read(dir,'grid-step'),lower().proof);
  assert.deepEqual(read(dir,'projection'),projection);
  const rows=read(dir,'rows');
  const strip=({times,...r})=>r;
  assert.deepEqual(rows.observations.map(strip),read('prism/linear-use','rows').observations.map(strip));
  const one=read(dir,'scales'),many=read(dir,'shared');
  const limits=scales(rows,one);
  assert.deepEqual(scales(rows,many),limits);
  for(const [i,row] of many.observations.entries()){
    assert(row.count>1);
    assert.notEqual(row.digest,one.observations[i].digest);
  }
  const images=read(dir,'images');
  assert.deepEqual(images.map(i=>i.module),rows.providers.map(p=>p.module));
  const {proof}=lower();
  assert.equal(images[0].translatedLiteralBytes,0);
  assert.equal(images[0].signedLiteralBytes,proof.tableBytes);
  assert.equal(images[1].translatedLiteralBytes,proof.tableBytes);
  assert.equal(images[1].signedLiteralBytes,0);
  const counters=read(dir,'features');
  assert.equal(counters.length,images.length);
  const features=images.map(i=>counters.find(f=>f.module===i.module));
  assert.deepEqual(features.map(x=>x.module),images.map(x=>x.module));
  const op='i16x8.relaxed_dot_i8x16_i7x16_s';
  assert(features[0].instructions['i32x4.relaxed_dot_i8x16_i7x16_add_s']>0);
  const count=proof.consumers*proof.parts.length;
  const intake=read(dir,'intake');
  assert.equal(intake.source,projection.dispatcher);
  assert.equal(intake.lease,identity(lease()));
  assert(intake.sites>0);
  const producers=read(dir,'producer');
  assert.deepEqual(producers.map(row=>row.module),images.map(row=>row.module));
  for(const record of producers){
    const {width,groups,parts}=proof;
    const n=width*groups*parts.length;
    assert.equal(record.checked,n*(n/width));
    assert(Number.isSafeInteger(record.blank)&&record.blank>=0&&record.blank<=n/width);
    assert.equal(record.blank,producers[0].blank);
    assert.equal(record.products,(n+1)*proof.domains.length*(1+parts.length));
    for(const key of ['products','digest'])assert.equal(record[key],producers[0][key]);
  }
  const linked=read(dir,'instructions');
  const [a,b]=rows.providers.map(p=>linked.filter(s=>s.module===p.module));
  assert.deepEqual(a,read('prism/linear-use','instructions').filter(s=>s.module===rows.providers[0].module));
  assert.deepEqual(b.map(s=>[s.symbol,s.dots]),a.map(s=>[s.symbol,s.dots]));
  const wat=readFileSync(join(dir,'compact.wat'),'utf8');
  const sites=inspect(wat,linked,images[1].module,proof);
  assert.deepEqual(features[1].instructions,{...features[0].instructions,[op]:count*sites.length});
  for(const body of wat.trimEnd().split(/(?=^  \(func )/m)){
    const ops=body.trim().split('\n').map(line=>line.trim().split(/\s+/)[0]);
    assert.equal(ops.filter(x=>x===op).length,count);
    assert(!ops.some(x=>x.startsWith('i16x8.extmul')));
  }
  return identity({emission,projection,producers,intake,rows,one,many,limits,images,features,linked,sites,wat:identity(wat)});
}
export function protocol(dir){
  const runs=sample(dir),initial=observe(dir,runs);
  const steps=[
    {id:'original',requires:[],payloadKappa:identity({runs,initial,proof:numerical(dir)})},
    {id:'reverse',requires:['original'],payloadKappa:identity({source:source(),order:tasks.toReversed()})},
    {id:'confirmation',requires:['reverse'],payloadKappa:identity({require:['independent','combined'],
      clocks:['elapsedMs','wallMs'],sensitivity:'omit each adjacent pair'})}
  ];
  const {checkpoint}=read('prism/visit-price','equivalence');
  return protocolEnvelope({action:'create',initialCredits:checkpoint.credits,steps});
}
export function compare(dir){
  const commitment=check(protocol(dir),read(dir,'protocol'));
  const a=sample(dir),b=sample(join(dir,'confirmation'));
  const all=Object.fromEntries(tasks.map(k=>{
    assert.equal(a[k].length,b[k].length);
    return [k,[...a[k],...b[k]]];
  }));
  const initial=observe(dir,a),independent=observe(dir,b),combined=observe(dir,all);
  const {control,candidate}=combined;
  const measure=block=>Object.fromEntries(tasks.map(k=>[k,block[k].map(meter)]));
  const prices={control,candidate,initial:measure(a),independent:measure(b)};
  return {commitment,initial,independent,combined,prices,...price(prices)};
}
const bindings=(dir,prices)=>{
  const {proof}=lower();
  const intake=read(dir,'intake'),producer=read(dir,'producer');
  const {control,candidate}=prices;
  assert.deepEqual(producer.map(p=>p.module),[control,candidate]);
  assert.equal(intake.source,projection.dispatcher);
  assert.equal(intake.lease,identity(lease()));
  return {source:source(),provider:identity({projection,proof,intake,producer}),frontier:proof.key,
    capacity:identity([proof.tableBytes,proof.domains.map(d=>d.bounds)]),visits:identity(proof.parts)};
};
export function publicVerify(dir){
  const graph=validate(read(dir,'graph'));
  const fresh=check(protocolEnvelope(read(dir,'protocol-graph')),read(dir,'protocol'));
  const prices=read(dir,'prices');
  assert.deepEqual(Object.keys(prices.initial),tasks);
  const delivery=identity({prices,...price(prices)});
  for(const [id,digest] of Object.entries({...bindings(dir,prices),fresh,delivery}))
    assert.equal(graph.steps.find(s=>s.id===id).payloadKappa,digest);
  return check(graph,read(dir,'equivalence'));
}
export async function plan(dir){
  const selection=compare(dir);
  const checked=await oracle();
  const {proof}=lower();
  assert(Number.isSafeInteger(checked)&&checked>0);
  return envelope({...bindings(dir,selection.prices),dispatch:numerical(dir),lifecycle:identity({checked,proof}),
    fresh:selection.commitment,comparison:identity({selection,records:sample(join(dir,'confirmation'))}),
    delivery:identity({prices:selection.prices,selected:selection.selected,gate:selection.gate})});
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  if(mode==='numerical')console.log(numerical(dir));
  else if(mode==='prepare'){
    assert(!existsSync(join(dir,'confirmation'))&&!existsSync(join(dir,'protocol.json')));
    writeRecord(join(dir,'protocol-graph.json'),protocol(dir));
  }else if(mode==='admit')console.log(check(protocol(dir),read(dir,'protocol')));
  else if(mode==='compare'){
    const graph=await plan(dir);
    const selection=compare(dir);
    writeRecord(join(dir,'selection.json'),selection);
    writeRecord(join(dir,'prices.json'),selection.prices);
    writeRecord(join(dir,'graph.json'),graph);
  }else{
    if(mode==='replay')assert.deepEqual(read(dir,'graph'),await plan(dir));
    console.log(publicVerify(dir));
  }
}
