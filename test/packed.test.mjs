import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import evidence from '../prism/packed-comparison.json' with {type:'json'};
import reference from '../prism/resolved-comparison.json' with {type:'json'};
import proof from '../prism/packed-flow.json' with {type:'json'};
import {requests,packedSource} from '../tools/leaf-contract.mjs';
import {createTelemetry} from '../src/telemetry.mjs';

test('the packed contraction and placement receipts bind both host programs and the reference',()=>{
  const archived=JSON.parse(readFileSync('prism/packed-source.json'));
  // The historical flow pins its instrumentation separately from the
  // numerical source manifest. Both must retain the original bytes.
  const instrumentation=proof.checkpoint.steps.find(step=>step.id==='receipt').payloadKappa;
  const bindings={...evidence.sources,'src/telemetry.mjs':instrumentation};
  for(const [name,bytes] of Object.entries(archived)){
    assert.equal(kappa(Buffer.from(bytes)),bindings[name],name);
    assert.notEqual(kappa(readFileSync(name)),bindings[name],name);
  }
  for(const [name,digest] of Object.entries(evidence.sources))
    assert.equal(packedSource(name),digest,name);
  const {checkpoint,verification}=proof;
  assert.equal(verification.verified,true);
  assert.deepEqual(verification.contradictions,[]);
  assert.equal(checkpoint.credits,requests.packed.initialCredits);
  assert.deepEqual(checkpoint.steps.map(({id,payloadKappa,requires})=>({id,payloadKappa,requires})),requests.packed.steps);
  for(const key of ['weights','modelKappa','request','promptTokens','outputTokens','scoreKappa'])
    assert.deepEqual(evidence[key],reference[key]);
  assert.equal(evidence.request.cache_prompt,false);
  assert.equal(evidence.request.stream,true);
  assert.equal(evidence.request.logprobs,true);
});

test('signed lookup covers the complete IQ3 code and orientation domains',()=>{
  // One position isolates each of the 256 Q8 coefficients for every code
  // and every sign nibble. The explicit format has one more code bit.
  const lanes=256,orientations=2**4;
  assert.deepEqual(evidence.checked,{Indexed:(2**8)*orientations*lanes,Explicit:(2**9)*orientations*lanes});
  const signatures=new Set();
  for(const t of evidence.timings) {
    assert.ok(Object.hasOwn(evidence.checked,t.grid));
    for(const key of ['expandedNs','packedNs','borrowNs','rows','blocks','width'])
      assert.ok(Number.isSafeInteger(t[key])&&t[key]>0);
    signatures.add([t.grid,t.rows,t.blocks,t.width].join('/'));
  }
  assert.equal(signatures.size,evidence.timings.length);
  for(const grid of Object.keys(evidence.checked)) {
    const cases=evidence.timings.filter(t=>t.grid===grid);
    assert.ok(cases.some(t=>t.width===1));
    assert.ok(cases.some(t=>t.width>1));
    assert.ok(new Set(cases.map(t=>t.blocks)).size>1);
  }
});

test('fresh inference conserves grants and records fault waits independently of operator time',async t=>{
  const ref=reference.trials.find(r=>r.experiment==='corrected'&&r.arm==='resolved');
  const backends=new Set([ref.backend]);
  const sdk=createTelemetry();
  t.after(()=>sdk.shutdown());
  let wait=0;
  for(const series of ['arithmetic','residency']){
    const rows=evidence.trials.filter(r=>r.series===series);
    assert.deepEqual(rows.map(r=>r.arm),['reference','packed','packed','reference']);
    assert.equal(rows[1].backend,rows[2].backend);
    backends.add(rows[1].backend);
    for(const r of rows){
      assert.equal(r.arm==='reference',r.backend===ref.backend);
      assert.ok(r.totalMs>r.firstMs&&r.firstMs>0);
      assert.equal(r.stepsPerSecond,(reference.outputTokens-1)*1000/(r.totalMs-r.firstMs));
      assert.equal(r.promptReferences,ref.prompt.references);
      assert.equal(r.promptPlansReused,ref.prompt.plansReused);
      assert.equal(r.promptOperandsReused,ref.prompt.operandsReused);
      assert.equal(r.decodeReferences,ref.decode.references);
      assert.ok(r.hits>0&&r.borrowedBytes>0&&r.hits+r.prepared<=r.decodeReferences);
      assert.equal(r.activeGrants,r.prepared-r.retired);
      assert.ok(r.activeGrants>=0&&r.minSpareBytes>=0&&r.finalLiveBytes<=r.peakPayloadBytes);
      assert.equal(r.activeGrants===0,r.finalLiveBytes===0);
      if(r.arm==='packed'&&series==='residency'){
        assert.ok(r.decodeFaultWaitNs>=0&&r.decodeFaultWaitNs<=r.decodeWorkerSpanNs);
        sdk.providerCosts({restoration:r.decodeFaultWaitNs},{providerKappa:r.backend});
        wait+=r.decodeFaultWaitNs;
      } else assert.equal(r.decodeFaultWaitNs,undefined);
    }
  }
  assert.equal(backends.size,3);
  const metrics=(await sdk.snapshot()).metrics;
  const samples=metrics.find(m=>m.descriptor.name==='vtensor.provider.duration').dataPoints;
  const measured=samples.filter(s=>s.attributes['prism.phase']==='restoration').reduce((n,s)=>n+s.value,0);
  assert.equal(Math.round(measured*1e9),wait);
});
