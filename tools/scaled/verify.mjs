import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verifyRun} from '../interleave/observe.mjs';
import {checkJoins} from '../joins/observe.mjs';
import {decision} from '../joins/promote.mjs';
import {verify as prior} from '../joins/verify.mjs';
import {coordinates} from '../interleave/lower.mjs';
import {lower} from './lower.mjs';
import reference from '../../prism/joins/lifecycle.json' with {type:'json'};
import catalog from '../../prism/experts.json' with {type:'json'};
import authority from '../../prism/joins/equivalence.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const positive=x=>assert(Number.isFinite(x)&&x>0);
export function assess({providers,observations},workloads){
  const [control,candidate]=providers.map(p=>p.module);
  assert.equal(providers.length,2);
  assert.equal(control,reference.wasmSha256);
  assert.match(candidate,/^[a-f0-9]{64}$/);
  assert.notEqual(candidate,control);
  const seen=new Map();
  const leaves=new Set(catalog.shards.flatMap(({entries})=>entries.map(({leaves})=>
    'blake3:'+Buffer.from(leaves,'base64').subarray(0,Buffer.from(catalog.root.slice('blake3:'.length),'hex').length).toString('hex'))));
  for(const {stats} of providers)for(const suffix of ['s','xxs']){
    for(const family of ['compact','iq3']){
      const {dot,mul,ext}=stats['prism_'+family+'_'+suffix];
      for(const count of [dot,mul,ext])assert(Number.isSafeInteger(count)&&count>=0);
    }
  }
  let verifiedScores=0;
  for(const {suffix,width,rows,leaf,columns,digest,times} of observations){
    const key=[suffix,width,rows,leaf].join('/');
    assert(leaves.has(leaf));
    assert(Number.isSafeInteger(width)&&width>0&&Number.isSafeInteger(rows)&&rows>0);
    verifiedScores+=rows*columns;
    assert.match(digest,/^[a-f0-9]{64}$/);
    assert.equal(columns,(seen.get(key)??0)+1);
    seen.set(key,columns);
    assert.equal(times.length,providers.length);
    for(const pair of times){assert.equal(pair.length,2);pair.forEach(positive);}
  }
  assert.deepEqual(new Set(observations.map(x=>x.suffix)),new Set(['s','xxs']));
  for(const count of seen.values())assert.equal(count,coordinates().bytes);
  const paired={};
  for(const [name,target] of Object.entries({prefill:reference.runs.prefill,generation:reference.runs.trial})){
    const runs=workloads[name],order=[candidate,control,control,candidate];
    assert(runs.length&&runs.length%order.length===0);
    paired[name]=runs.map((r,i)=>{
      assert.equal(r.module,order[i%order.length]);
      assert.equal(r.workers,runs[0].workers);
      assert.equal(r.operands,target.operands);
      assert.equal(r.usage.cached,0);
      verifyRun(r,target);
      checkJoins(r.pins,r.elapsedMs);
      for(const field of ['transportColumns','transportProducts','routeCoefficients','routeMacs'])
        assert.equal(r.pins[field],target.pins[field]);
      positive(r.readyMs);
      assert(r.wallMs>=r.elapsedMs+r.readyMs);
      return {candidate:r.module===candidate,wallMs:r.wallMs,elapsedMs:r.elapsedMs};
    });
  }
  return {control,candidate,geometries:seen.size,verifiedScores,...decision(paired)};
}
export async function plan(dir){
  const proof=lower().proof;
  const image=read(dir,'image');
  assert.deepEqual(image.proof,proof);
  assert.equal(image.cases,(proof.args.activation[1]-proof.args.activation[0]+1)*(proof.lanes*proof.groups+2));
  const vector=coordinates().bytes;
  const scaleSlot=Math.ceil(Float32Array.BYTES_PER_ELEMENT/vector)*vector;
  assert.equal(image.originalBytes,scaleSlot+proof.groups*(proof.lanes+vector));
  assert.equal(image.scaledBytes,scaleSlot+proof.groups*proof.lanes*Int16Array.BYTES_PER_ELEMENT);
  const rows=read(dir,'rows');
  const workloads={prefill:read(dir,'prefill'),generation:read(dir,'generation')};
  const verdict=assess(rows,workloads);
  const steps=[];
  function add(id,value,files,...requires){
    const inputs=files.map(path=>[path,identity(readFileSync(path,'utf8'))]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const release=add('admitted-browser',await prior('prism/joins'),['prism/joins/lifecycle.json']);
  const cut=add('finite-cut',proof,['prism/obligations/finite.mjs','prism/obligations/demand.mjs',
    'tools/scaled/lower.mjs','tools/packed-simd.rs','prism/products/packed.rs','prism/products/disclosed.rs',
    'prism/products/rows.rs','prism/products/consequence.rs','tools/interleave/lower.mjs'],release);
  const numerical=add('ordered-reduction',image,['tools/scaled/check.rs','tools/scaled/check.mjs',
    'test/browser-scaled.test.mjs'],cut);
  const tables=add('linked-operands',rows,['tools/scaled/inspect.sh','tools/scaled/rows.mjs','prism/experts.json',
    'tools/scaled/build.sh','tools/interleave/control.sh','tools/interleave/build.sh'],numerical);
  const trials=Object.entries(workloads).map(([name,value])=>add(name,value,
    ['tools/scaled/trial.mjs','tools/interleave/trial.mjs','tools/probe-browser.mjs'],tables));
  add('latency-comparison',verdict,['tools/scaled/qualify.sh','tools/scaled/verify.mjs',
    'tools/joins/promote.mjs','tools/joins/observe.mjs','tools/interleave/observe.mjs'],...trials);
  return {graph:{action:'create',initialCredits:authority.checkpoint.credits,steps},verdict};
}
export async function verify(dir){
  const {graph,verdict}=await plan(dir);
  assert.deepEqual(read(dir,'selection'),verdict);
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='issue'){
    const {graph,verdict}=await plan(dir);
    const receipt=await issue(graph);
    check(graph,receipt);
    writeRecord(join(dir,'selection.json'),verdict);
    writeRecord(join(dir,'equivalence.json'),receipt);
  }
  console.log(await verify(dir));
}
