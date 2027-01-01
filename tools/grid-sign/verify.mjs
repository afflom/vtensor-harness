// The public graph seals the private launch records. Replaying the two
// executions requires the corresponding local model volume.
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync,readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {check,writeRecord} from '../qualify-flows.mjs';
import {inputs,observe,read,tasks} from '../residual/compare.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {envelope,validate} from '../visit-price/receipt.mjs';
import {lower} from './lower.mjs';
import {verify as oracle} from './check.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};
const {validate:protocolEnvelope}=await import('../port-overlap/confirm.mjs');
const {sensitivity}=await import('../visit-price/observe.mjs');
const {scales}=await import('../linear-use/verify.mjs');
const sample=dir=>Object.fromEntries(tasks.map(k=>[k,read(dir,k)]));
const source=()=>identity(inputs(['prism/obligations/orientation.mjs','prism/obligations/support.mjs',
  'prism/obligations/resolution.mjs','bare-metal/context/system/algebra.mjs',
  'test/browser-grid-sign.test.mjs',...['qualify.sh','report.mjs','image.mjs','check.mjs','build.sh','measure.sh','confirm.sh','lower.mjs','verify.mjs',
    '../linear-use/lower.mjs','../linear-use/verify.mjs','../grid-index/lower.mjs','../column-domain/resolve.mjs',
    '../column-domain/settle.mjs','../residual/bind.mjs','../residual/compare.mjs','../residual/control.sh',
    '../visit-price/observe.mjs','../port-overlap/confirm.mjs','../visit-price/receipt.mjs'].map(f=>'tools/grid-sign/'+f)]));
export function numerical(dir){
  const emission=read(dir,'emission');
  assert.deepEqual(lower(emission).proof,lower().proof);
  assert.deepEqual(read(dir,'grid-sign'),lower().proof);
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
  assert(images[0].signedLiteralBytes>=lower().proof.signedBytes);
  assert(images[1].magnitudeLiteralBytes>=lower().proof.magnitudeBytes);
  const linked=read(dir,'instructions');
  const [a,b]=rows.providers.map(p=>linked.filter(s=>s.module===p.module));
  assert.deepEqual(a,read('prism/linear-use','instructions').filter(s=>s.module===rows.providers[0].module));
  assert.deepEqual(b.map(s=>[s.symbol,s.dots]),a.map(s=>[s.symbol,s.dots]));
  const wat=readFileSync(join(dir,'compact.wat'),'utf8');
  // The pinned optimizer selects ±magnitude by the zero test. Check
  // each consumer in each linked codec, separately from the Rust syntax.
  const bodies=wat.trimEnd().split(/(?=^  \(func )/m);
  assert.equal(bodies.length,b.length);
  const {consumers,parts}=lower().proof;
  const symbols=new Set(b.map(s=>'$'+s.symbol));
  for(const body of bodies){
    const code=body.trim().split('\n').map(line=>line.trim().split(/\s+/));
    assert(symbols.delete(code[0][1]));
    for(const op of ['i8x16.shuffle','v128.and','i8x16.eq','i8x16.neg','v128.bitselect'])
      assert.equal(code.filter(([key])=>key===op).length,consumers*parts.length);
  }
  return identity({emission,projection,rows,one,many,limits,images,linked,wat:identity(wat)});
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
  const units=Object.fromEntries(tasks.map(k=>[k,all[k].map(({module,elapsedMs,readyMs,wallMs})=>
    ({candidate:module===candidate,elapsedMs,readyMs,wallMs}))]));
  const checks={independent:independent.observations,combined:combined.observations};
  for(const [k,groups] of Object.entries(sensitivity(units)))
    groups.forEach((group,i)=>checks[k+'-without-'+i]=group);
  const gate=compileGate(checks)(checks);
  const selected=gate.eligible?candidate:control;
  return {commitment,initial,independent,combined,gate,selected};
}
const bindings=()=>{
  const {proof}=lower();
  return {source:source(),provider:identity({projection,proof}),frontier:proof.key,
    capacity:identity([proof.signedBytes,proof.magnitudeBytes,proof.plane]),visits:identity(proof.parts)};
};
export function publicVerify(dir){
  const graph=validate(read(dir,'graph'));
  const fresh=check(protocolEnvelope(read(dir,'protocol-graph')),read(dir,'protocol'));
  for(const [id,digest] of Object.entries({...bindings(),fresh}))
    assert.equal(graph.steps.find(s=>s.id===id).payloadKappa,digest);
  return check(graph,read(dir,'equivalence'));
}
export async function plan(dir){
  const selection=compare(dir);
  const checked=await oracle();
  const {proof}=lower();
  assert.equal(checked,proof.banks*proof.code*2**proof.byte*proof.parts.flat().length);
  return envelope({...bindings(),dispatch:numerical(dir),lifecycle:identity({checked,proof}),
    fresh:selection.commitment,comparison:identity({selection,records:sample(join(dir,'confirmation'))}),
    delivery:identity({selected:selection.selected,gate:selection.gate})});
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  if(mode==='prepare'){
    assert(!existsSync(join(dir,'confirmation'))&&!existsSync(join(dir,'protocol.json')));
    writeRecord(join(dir,'protocol-graph.json'),protocol(dir));
  }else if(mode==='admit')console.log(check(protocol(dir),read(dir,'protocol')));
  else if(mode==='compare'){
    const graph=await plan(dir);
    writeRecord(join(dir,'selection.json'),compare(dir));
    writeRecord(join(dir,'graph.json'),graph);
  }else{
    if(mode==='replay')assert.deepEqual(read(dir,'graph'),await plan(dir));
    console.log(publicVerify(dir));
  }
}
