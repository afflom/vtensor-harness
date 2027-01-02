import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {evaluate} from './price.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {check,writeRecord} from '../qualify-flows.mjs';
import {envelope} from '../visit-price/receipt.mjs';
import {read} from './compile.mjs';
import pin from '../../prism/volume/pin.json' with {type:'json'};
import model from '../../prism/qwen.json' with {type:'json'};
import receipt from '../../prism/cover/equivalence.json' with {type:'json'};
import {proofProgram} from '../../prism/obligations/resolution.mjs';

// Even a favorable price on a closed graph cannot supply live evidence.
// Unproved obligations stay visible as residuals in the published decision.
export function requirements({gate,withinRecordedSlack}){
  const inputs=['measured acquisition clocks','observed pool slack','live simultaneous authority',
    'exclusive destination grant','ordered numerical consumers','complete request comparison'];
  const rules=inputs.map(claim=>({claim,law:null,deps:null}));
  const root=rules.length;
  rules.push({claim:'live execution',law:'all dependencies admitted',deps:rules.map((_,i)=>i)});
  const evidence=new Map();
  if(gate.eligible)evidence.set(inputs[0],identity(gate));
  if(withinRecordedSlack)evidence.set(inputs[1],identity({withinRecordedSlack}));
  const {plan}=proofProgram(rules)(evidence);
  const missing=plan.supports[plan.references[root]].map(i=>inputs[i]);
  assert(missing.length&&plan.residual.includes(root));
  return {program:plan.program,missing};
}

export function plan(dir){
  const {protocol,data,first,last,result}=evaluate(dir);
  assert.deepEqual(result,read(dir,'decision'));
  const mount=read(dir,'stream-mount');
  assert(Number.isFinite(mount.mountMs)&&mount.mountMs>0);
  assert.equal(mount.imageBytes,pin.volume.size);
  assert.equal(mount.catalogBytes,pin.catalogBytes);
  assert.equal(mount.headerBytes,pin.headerBytes);
  assert.deepEqual(mount.views,model.shards.map(s=>s.bytes));
  const {trace,stream,order,map,results,plans}=data;
  assert.equal(trace.counts.localBytes,stream.localBytes);
  assert(stream.sourceBytes>=stream.localBytes&&stream.firstMs>0&&stream.totalMs>=stream.firstMs);
  assert(stream.usage.cached===0&&stream.runtimePeakBytes>=trace.counts.poolPeakBytes);
  const parent=check(read('prism/cover','graph'),receipt);
  const sources=['tools/incidence/verify.mjs','tools/incidence/qualify.sh',
    'tools/ready/stream.mjs','tools/volume/probe.mjs','src/prism/volume.mjs',
    'prism/obligations/resolution.mjs','test/browser-incidence.test.mjs','test/browser-incidence-receipt.test.mjs'];
  const remaining=Object.fromEntries(Object.entries(result.eligibility).map(([k,v])=>[k,requirements(v)]));
  return envelope({
    source:identity({protocol,sources:sources.map(path=>[path,identity(readFileSync(path,'utf8'))])}),
    provider:identity({parent,pin,map,mount}),frontier:identity({order,trace}),
    capacity:identity({results,plans}),visits:identity(stream),dispatch:identity(first),
    lifecycle:identity({backing:results.backing,tail:results.unconsumed,limit:results.limit}),
    fresh:identity(last),comparison:identity(result),delivery:identity({remaining,worker:stream.worker,wasm:stream.wasmSha256})
  });
}
export function replay(dir){
  const graph=plan(dir);
  assert.deepEqual(graph,read(dir,'graph'));
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='prepare')writeRecord(join(dir,'graph.json'),plan(dir));
  else console.log(replay(dir));
}
