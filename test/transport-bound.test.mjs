import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import catalog from '../prism/experts.json' with {type:'json'};
import repeated from '../prism/contribution-repeat.json' with {type:'json'};
import flow from '../prism/contribution-flow.json' with {type:'json'};
import {test} from 'node:test';
import assert from 'node:assert/strict';
import route from '../prism/consequences.json' with {type:'json'};
import graph from '../prism/harness-model.json' with {type:'json'};
import {transportBound} from '../tools/transport-bound.mjs';
import sample from '../prism/route-sample.json' with {type:'json'};
import report from '../prism/representation-comparison.json' with {type:'json'};

test('ideal transport retires later uses first and pins the full active gather',()=>{
  const [a,b,c]=sample.groups[0];
  const width=transportBound([[a]],Number.MAX_SAFE_INTEGER).firstBytes;
  const groups=[[a,b],[c],[a],[b]];
  assert.equal(transportBound(groups,2*width).restoreBytes,width);
  assert.equal(transportBound(groups,3*width-1).restoreBytes,1);
  assert.equal(transportBound(groups,3*width).restoreBytes,0);
  assert.throws(()=>transportBound(groups,2*width-1));
  assert.throws(()=>transportBound([[a,a]],2*width));
});

test('the routed trace distinguishes first reads from the offline restoration bound',()=>{
  assert.equal(sample.weights,report.weights);
  for(const {costs} of report.candidate.trials) {
    const bound=transportBound(sample.groups,costs.poolCapacityBytes);
    assert.equal(bound.firstBytes,costs.firstReadBytes);
    assert.equal(bound.repeatBytes,costs.withinVisitBytes);
    assert.ok(bound.restoreBytes>0 && bound.restoreBytes<=costs.withinReadBytes);
    const larger=transportBound(sample.groups,costs.graphCapacityBytes);
    assert.ok(larger.restoreBytes>0 && larger.restoreBytes<bound.restoreBytes);
  }
});

test('signed IQ3 symbols preserve both activations on native and SIMD128 hosts',()=>{
  for(const data of [route,repeated]){
    assert.equal(data.orderedProgram,kappa(readFileSync('prism/products/ordered.rs')));
    const leaves=data.operands.map(name=>{
      const entry=catalog.shards.flatMap(s=>s.entries).find(e=>e.name===name);
      assert.equal(entry.stride,data.stride);
      return Buffer.from(entry.leaves,'base64');
    });
    const bytes=Buffer.from(catalog.root.split(':')[1],'hex').length;
    const coordinates=data.indices.flatMap(i=>leaves.map(ids=>'blake3:'+ids.toString('hex',i*bytes,(i+1)*bytes)));
    assert.deepEqual(data.coordinates,coordinates);
    assert.equal(data.symbolProgram,kappa(readFileSync('prism/products/symbols.rs')));
    for(const provider of [data,data.chromium]){
      const s=provider.symbols;
      assert.equal(s.blocks,2*data.integerBlocksMatched);
      // Fused publication and three reverse-order executions on both inputs.
      assert.equal(s.orderedWords,4*data.matchedWords);
      assert.ok(s.prepareNs>0 && s.activationBytes>0);
      assert.equal(s.activationBytes,data.symbols.activationBytes);
      assert.ok(s.samplesNs.length>0 && s.samplesNs.every(n=>n>0));
      assert.equal(s.meanNs,Math.floor(s.samplesNs.reduce((a,b)=>a+b,0)/s.samplesNs.length));
    }
    assert.equal(data.chromium.symbols.host,'simd128');
  }
});

test('the disclosed route resolves each signed vector once across both projections',()=>{
  assert.equal(route.weights,sample.weights);
  assert.equal(route.modelKappa,graph.facets.desiredState.execution.schedule.routed.control);
  assert.equal(route.indices.length,report.routed.width);
  assert.equal(new Set(route.indices).size,route.indices.length);
  assert.equal(route.operands[0].replace('.ffn_gate_', '.ffn_up_'),route.operands[1]);
  assert.equal(route.publicationBytes,route.stride*route.indices.length);
  assert.equal(route.disclosedVectorBuilds,route.distinctVectors);
  assert.equal(route.blockVectorBuilds,route.disclosedVectorBuilds);
  assert.equal(route.blockPairBuilds,route.disclosedPairBuilds);
  assert.ok(route.blockStorageBytes<route.disclosedMapCapacityBytesExcludingOverhead);
  for(const key of ['weights','modelKappa','program','outputKappa','matchedWords','canonicalVectors','integerBlocksMatched'])
    assert.equal(repeated[key],route[key]);
  assert.ok(route.canonicalVectors<route.distinctVectors);
  assert.equal(route.matchedWords,route.rowsMatched*2);
  assert.match(route.outputKappa,/^blake3:[0-9a-f]{64}$/);
  for(const provider of [route,route.chromium,repeated,repeated.chromium]){
    assert.equal(provider.rowsMatched,route.rowsMatched);
    assert.equal(provider.canonicalVectors,route.canonicalVectors);
    assert.equal(provider.integerBlocksMatched,route.integerBlocksMatched);
    assert.ok(provider.integerBlocksMatched>=provider.rowsMatched);
    const strategies=new Map(provider.traversals.map(t=>[t.order,t]));
    const {Rows,Activation,Canonical,Parallel,Mirrored,Prepared}=Object.fromEntries(strategies);
    assert.equal(Activation.vectors,route.distinctVectors);
    assert.equal(Canonical.vectors,route.canonicalVectors);
    assert.equal(Canonical.tableBytes,Parallel.tableBytes);
    assert.equal(Mirrored.tableBytes,Parallel.tableBytes*2);
    assert.equal(Prepared.tableBytes,Mirrored.tableBytes);
    assert.equal(Prepared.vectors,Mirrored.vectors);
    assert.equal(Mirrored.vectors,Parallel.vectors);
    assert.ok(Parallel.vectors>=Canonical.vectors);
    const extra=Prepared.bytes-Mirrored.bytes;
    assert.ok(extra>0);
    for(const t of strategies.values()){
      assert.equal(t.samplesNs.length,strategies.size*2);
      assert.ok(t.samplesNs.every(n=>n>0));
      assert.equal(t.meanNs,Math.floor(t.samplesNs.reduce((a,b)=>a+b,0)/t.samplesNs.length));
      assert.equal(t.costNs,t.meanNs+provider.blockPlanningNs+(t===Prepared?provider.preparedNs:0));
      if(t!==Activation) assert.equal(t.pairs,0);
      assert.equal(t.residentBytes,Rows.bytes+extra+t.tableBytes);
    }
    for(const [space,cost,choice] of [['bytes','costNs','selectedTraversal'],['residentBytes','meanNs','residentTraversal']]){
      const eligible=provider.traversals.filter(t=>t[space]<=provider.grantBytes);
      eligible.sort((a,b)=>a[cost]-b[cost]||a[space]-b[space]);
      assert.equal(eligible[0].order,provider[choice]);
    }
    assert.ok(provider.changedExecutionNs>0);
  }
  assert.equal(kappa(readFileSync('prism/products/disclosed.rs')),route.program);
  const {checkpoint,verification}=flow;
  assert.equal(verification.verified,true);
  assert.deepEqual(verification.contradictions,[]);
  const steps=new Map(checkpoint.steps.map(s=>[s.id,s]));
  assert.equal(steps.get('selection').payloadKappa,kappa(readFileSync('prism/route-sample.json')));
  for (const [i,id] of route.coordinates.entries()) {
    const extent=steps.get('extent-'+i);
    assert.equal(extent.payloadKappa,id);
    assert.deepEqual(extent.requires,['selection','basis']);
  }
  assert.equal(steps.get('ranks').payloadKappa,route.symbolProgram);
  assert.deepEqual(steps.get('ranks').requires,route.coordinates.map((_,i)=>'extent-'+i));
  assert.equal(steps.get('ordered').payloadKappa,route.orderedProgram);
  assert.deepEqual(steps.get('ordered').requires,['activation','ranks','traversal']);
  assert.equal(steps.get('traversal').payloadKappa,route.program);
  assert.equal(steps.get('basis').payloadKappa,graph.facets.desiredState.execution.rowProgram.grid);
  assert.equal(steps.get('release').payloadKappa,kappa(readFileSync('prism/consequences.json')));
  assert.deepEqual(steps.get('release').requires,['gate-fold','up-fold']);
  assert.deepEqual(steps.get('vector').requires,['canonical','orientation']);
  assert.equal(steps.get('canonical').payloadKappa,route.program);
  assert.deepEqual(steps.get('traversal').requires,['activation','gate','up','basis']);
  assert.equal(steps.get('activation').payloadKappa,route.activationKappa);
  for(const leg of ['gate','up']){
    assert.deepEqual(steps.get(leg).requires,['selection']);
    assert.equal(steps.get(leg).payloadKappa,sample.weights);
    assert.equal(steps.get(leg+'-fold').payloadKappa,route.outputKappa);
    assert.ok(steps.get(leg+'-fold').requires.includes('vector'));
    assert.ok(steps.get(leg+'-fold').requires.includes('ordered'));
  }
  assert.ok(route.disclosedPairBuilds>0 && route.disclosedPairBuilds<=route.pairBuilds);
  assert.ok(route.disclosedLiveValuePeakBytes>0 && route.rowsMatched>0);
  assert.ok(route.vectorHits>0 && route.pairHits>0);
  assert.equal(route.pairBuilds+route.pairHits,2*route.vectorBuilds);
});
