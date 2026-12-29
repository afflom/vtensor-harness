import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import graph from '../prism/harness-model.json' with {type:'json'};
import artifact from '../prism/provider.json' with {type:'json'};
import {bindLifecycle,providerScope,lifecycle} from '../src/prism/execution.mjs';
import {createTelemetry} from '../src/telemetry.mjs';

test('only the provider guest admits dispatch, revocation and reuse',()=>{
  const s=providerScope();
  assert.throws(()=>s.step('open'),/Cold/);
  s.step('bind');
  for(const terminal of ['revoke','reject','confirm']){
    s.step('open');
    s.step('dispatch');
    assert.throws(()=>s.step('open'),/Running/);
    s.step(terminal);
    if(terminal==='confirm')s.step('finish');
    assert.throws(()=>s.step('open'),/Draining/);
    s.step('idle');
  }
  s.step('open');s.step('cancelActive');s.step('invalidate');
  assert.equal(s.state,'Cold');
  assert.equal(lifecycle.uml.transitions.length+2,artifact.runs.length);
  const changed=structuredClone(artifact);
  changed.prismModel.facets.uml.initialState='Ready';
  assert.throws(()=>bindLifecycle(changed),/Unverified/);
  assert.equal(execFileSync(process.execPath,['tools/emit-lifecycle.mjs'],{encoding:'utf8'}),
    readFileSync('prism/products/lifecycle.rs','utf8'));
});

test('provider phase costs and plan counts use separate OpenTelemetry instruments',async t=>{
  const sdk=createTelemetry({serviceName:'test'});
  t.after(()=>sdk.shutdown());
  const costs=Object.fromEntries(artifact.prismModel.facets.desiredState.cost.map(key=>[key,1000]));
  const {operators,waits}=graph.facets.desiredState.execution.schedule.partition;
  const work={...Object.fromEntries(operators.map(k=>[k,1000])),dispatch:100,tail:880,settle:20};
  const sample={...costs,work,quoteCpu:100,quoted:8,lanes:9,compiled:2,reused:3,fused:4,shared:5,encoded:6,retained:7};
  for(const change of [{work:undefined},{work:{...work,tail:881}},{work:{...work,extra:0}},
      {work:{...work,dense:-1}},{quoteCpu:NaN},{lanes:8}])
    assert.throws(()=>sdk.providerCosts({...sample,...change},{}), /work partition/);
  sdk.providerCosts(sample,{providerKappa:'fixture'});
  assert.throws(()=>sdk.providerCosts({address:-1},{}));
  const {metrics}=await sdk.snapshot();
  const metric=key=>metrics.find(m=>m.descriptor.name==='vtensor.provider.'+key).dataPoints;
  assert.equal(metric('duration').length,Object.keys(costs).length);
  assert.ok(metric('duration').every(p=>p.value===1e-6));
  assert.deepEqual(metric('decisions').map(p=>p.value).sort(),[2,3,4,5,6,7,8,9]);
  assert.equal(metric('graphs')[0].value,1);
  assert.equal(metric('operator.duration').length,operators.length);
  assert.equal(metric('synchronization.duration').length,waits.length);
  assert.equal(metric('quote.cpu')[0].value,1e-7);
  assert.ok(metric('operator.duration').every(p=>p.value===1e-6));
});
