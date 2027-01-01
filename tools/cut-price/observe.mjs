import {identity} from '../../src/prism/intent.mjs';
import {settlement} from './settlement.mjs';
// Bind existing comparators to the published worker and arithmetic
// receipts, without changing imports used by the archived releases.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {select} from '../column-domain/settle.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import control from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import {replace} from '../ready/lower.mjs';
const tag='?cut-price='+control.wasmSha256;
const url=path=>new URL(path,import.meta.url).href;
const hook=registerHooks({
  resolve(name,ctx,next){
    const r=next(name,ctx);
    if(ctx.parentURL?.endsWith(tag)){
      if(r.url.endsWith('/observe.mjs'))return {...r,url:r.url+tag};
      if(ctx.parentURL===url('../critical/observe.mjs')+tag&&name==='../../prism/joins/lifecycle.json')
        return next('../../prism/linear-use/lifecycle.json',ctx);
    }
    return r;
  },
  load(file,ctx,next){
    const r=next(file,ctx);
    if(file!==url('../ready/observe.mjs')+tag)return r;
    const marker='assert.deepEqual(sample[key],previous[key]);';
    return {...r,source:replace(Buffer.from(r.source).toString(),marker,
      'assert.deepEqual(sample[key],key==="wasmSha256"?'+JSON.stringify(control.wasmSha256)+':previous[key]);')};
  }
});
const reference=await import('../settle/observe.mjs'+tag).finally(()=>hook.deregister());
export function verifySample(sample){
  reference.verifySample(sample);
  assert.equal(sample.wasmSha256,control.wasmSha256);
  for(const [key,run] of Object.entries(sample.runs)){
    const prior=control.runs[key];
    assert.equal(run.operands,prior.operands);
    assert.deepEqual(run.scores,prior.scores);
    assert.deepEqual(run.usage,prior.usage);
  }
}
export function evaluate(sample,rows){
  verifySample(sample);
  for(const runs of Object.values(rows))
    assert.equal(new Set(runs.map(r=>identity(r))).size,runs.length,'Duplicate launch');
  const baseline=reference.evaluate(sample,rows);
  assert.equal(baseline.control,control.worker.workerSha256);
  const workloads={},routes={};
  for(const [key,runs] of Object.entries(rows)){
    routes[key]=[];
    workloads[key]=runs.map((r,i)=>{
      const {worker,pins:p,elapsedMs,wallMs,readyMs}=r;
      const candidate=worker.workerSha256===sample.worker.workerSha256;
      const jobs=reference.partition(p);
      const completed=p.inlineJoins+p.proveJoins+p.readJoins;
      const settled=p.inlineMicros+p.readMicros+p.proveMicros;
      assert.equal(r.localBytes,jobs.bytes.owner+jobs.bytes.early+jobs.bytes.late);
      assert.equal(r.leafReads,jobs.views.owner+jobs.views.early+jobs.views.late);
      assert.equal(r.sourceBytes,r.localBytes+r.rowProofReads+baseline.records[key][i].other);
      assert.equal(r.workers,control.activation.workers);
      if(candidate)assert.equal(p.readJoins+p.proveJoins,p.transportFrontiers);
      routes[key].push({candidate,completed,priced:p.pricedJoins,settledMicros:settled,
        advanceProofs:jobs.views.early,demandProofs:jobs.views.late});
      return {candidate,elapsedMs,wallMs,readyMs};
    });
  }
  const result=select(workloads);
  assert.deepEqual(result.observations,baseline.observations);
  const comparisons={fresh:result.observations};
  const gate=compileGate(comparisons)(comparisons);
  assert.equal(gate.eligible,result.promote);
  assert.equal(gate.eligible,baseline.promote);
  const admission=settlement(gate,routes);
  const {promote:timing,selected:byClock,...evidence}=baseline;
  assert.equal(byClock,timing?baseline.candidate:baseline.control);
  const promote=admission.eligible;
  return {...evidence,gate,placement:result.placement,routes,admission,promote,
    selected:promote?baseline.candidate:baseline.control};
}
