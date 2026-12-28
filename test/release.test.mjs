import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import graph from '../prism/harness-model.json' with {type:'json'};
import catalog from '../prism/experts.json' with {type:'json'};
import { address } from '../src/prism/admission.mjs';
import { product } from '../src/prism/qwen.mjs';
import { patchSet } from '../tools/release-contract.mjs';
import { parseManifest } from '../node_modules/prism-code/src/manifest.mjs';

test('deferred expert identities belong to this graph and ordered Qwen release', () => {
  assert.equal(catalog.root, product.root);
  assert.equal(catalog.shards.length, product.shards.length);
  assert.equal(address(catalog), graph.facets.desiredState.execution.paging.catalog);
});

test('every native, browser and shared runtime patch is bound to Prism', () => {
  assert.equal(patchSet(),graph.facets.desiredState.runtime.patchKappa);
});

test('both build targets, npm metadata and download links select one release', () => {
  assert.equal(product.id, 'prism');
  assert.equal(graph.prism, product.id);
  const units = 'native/systemd/' + product.id;
  assert.ok(readFileSync(units+'.service','utf8').includes('ExecStart=%h/.local/bin/'+product.id+'\n'));
  assert.ok(readFileSync(units+'-update.service','utf8').includes('/.local/lib/'+product.id+'/update.py'));
  assert.ok(readFileSync(units+'-update.timer','utf8').includes('[Timer]'));
  for (const path of ['package.json','package-lock.json']) {
    const metadata = JSON.parse(readFileSync(path));
    assert.equal(metadata.name,product.id);
    assert.equal(metadata.version,product.version);
  }
  for (const target of ['browser','node']) {
    const {manifest} = parseManifest(readFileSync('prism.toml','utf8'),{target});
    assert.equal(manifest.application.name, product.id);
    assert.equal(manifest.application.version, product.version);
  }
  const docs = readFileSync('README.md','utf8');
  for (const link of [product.download,product.download+'.sha256']) assert.ok(docs.includes('('+link+')'));
  assert.equal(graph.facets.desiredState.runtime.native.artifact,product.id);
  const [source,revision] = readFileSync('tools/kernels.lock','utf8').split('\n').find(s=>s.startsWith('vTensor ')).split(' ');
  assert.equal(source,'vTensor');
  assert.equal(revision,graph.facets.desiredState.runtime.native.vTensor);
});

test('the admitted Atlas and row program are identical to the published sources',async ()=>{
  const {kappa}=await import('../node_modules/prism-code/src/blake3.mjs');
  const {rowProgram} = graph.facets.desiredState.execution;
  for (const [file,key] of [['ops.rs','operations'],['exponential.rs','exponential']]) {
    assert.equal(kappa(readFileSync('prism/products/'+file)),rowProgram[key]);
  }
  const program = 'prism/products/rows.rs';
  assert.equal(kappa(readFileSync(program)),rowProgram.program);
  assert.equal(kappa(readFileSync('prism/atlas.json')),rowProgram.atlas);
  const browser = readFileSync('pages/activations/build.sh','utf8');
  assert.ok(readFileSync('native/provider.sh','utf8').includes('cp prism/products/{rows.rs,consequence.rs,grid.bin,ops.rs,exponential.rs} '));
  assert.ok(browser.includes('cp "$repo/prism/products/"{rows.rs,consequence.rs,grid.bin,ops.rs,exponential.rs,scores.rs,disclosed.rs,symbols.rs,packed.rs,radix.rs} activations/src/'));
  assert.ok(browser.includes('node "$repo/native/resolve-vector.mjs"'));
  assert.equal(kappa(readFileSync('prism/products/grid.bin')),rowProgram.grid);
  assert.equal(kappa(readFileSync('prism/products/provider.rs')),graph.facets.desiredState.execution.host.portable);
  assert.match(readFileSync('prism/products/lib.rs','utf8'),/^#!\[no_std\]/);
  const measurements = JSON.parse(readFileSync('prism/row-comparison.json'));
  // The earlier row benchmark predates the change to score reporting.
  assert.equal(kappa(readFileSync('prism/row-comparison.json')),rowProgram.benchmark);
  assert.notEqual(measurements.modelKappa,graph.modelKappa);
  const maps = JSON.parse(readFileSync('prism/map-comparison.json'));
  const {execution:{activations},runtime} = graph.facets.desiredState;
  assert.equal(kappa(readFileSync('prism/map-comparison.json')),activations.benchmark);
  assert.equal(kappa(readFileSync('prism/products/vector.mjs')),activations.specializer);
  assert.equal(measurements.current,maps.previous);
  const prefill = JSON.parse(readFileSync('prism/prefill-comparison.json'));
  assert.equal(maps.current,prefill.previous);
  const queries = JSON.parse(readFileSync('prism/query-comparison.json'));
  assert.equal(kappa(readFileSync('prism/query-comparison.json')),activations.queries);
  assert.equal(prefill.current,queries.previous);
  assert.notEqual(queries.current,queries.previous);
  const basis = JSON.parse(readFileSync('prism/basis-comparison.json'));
  assert.equal(queries.current,basis.previous);
  assert.equal(basis.weights,product.root);
  assert.equal(basis.program,rowProgram.previous);
  assert.equal(kappa(readFileSync('prism/products/consequence.rs')),rowProgram.dictionary);
  assert.equal(kappa(Buffer.from(readFileSync(program,'utf8').replace('include!("consequence.rs");\n\n',''))),basis.program);
  assert.notEqual(basis.previous,basis.current);
  const lease = JSON.parse(readFileSync("prism/lease-comparison.json"));
  assert.equal(lease.previous,basis.current);
  const schedule = JSON.parse(readFileSync('prism/schedule-comparison.json'));
  const guest = JSON.parse(readFileSync('prism/provider.json'));
  const {execution} = graph.facets.desiredState;
  assert.equal(kappa(readFileSync('prism/schedule-comparison.json')),execution.schedule.benchmark);
  assert.equal(schedule.previousModel,lease.modelKappa);
  assert.equal(schedule.previous,lease.current);
  assert.notEqual(schedule.previous,schedule.current);
  assert.equal(schedule.weights,product.root);
  assert.equal(guest.prismModel.modelKappa,execution.lifecycle);
  // Reconstruct the benchmark's original address from today's contract.
  // Only the distribution names and URIs may differ from the measured guest.
  const {modelKappa,...measured}=structuredClone(guest.prismModel);
  const {title,prism,uri,application}=JSON.parse(readFileSync('prism/schedule-identity.json'));
  Object.assign(measured,{title,prism,uri,operator:uri+'/operator'});
  measured.facets.desiredState.identity.name=prism;
  measured.facets.api.uri=uri;
  for (const [host,contract] of Object.entries(measured.facets.api)) {
    if (contract.uri) {
      assert.equal(contract.uri,graph.uri+'/api/'+host);
      contract.uri=application+'/api/'+host;
    }
  }
  assert.equal(schedule.lifecycle,address(measured));
  assert.deepEqual(execution.schedule.measurements,guest.prismModel.facets.desiredState.cost);
  for (const phase of execution.schedule.measurements) assert.ok(schedule['vtensor.provider.duration'][phase]>=0);
  assert.ok(schedule['vtensor.provider.decisions'].reused>0);
  assert.ok(schedule.cancellations.every(r=>r.releasedMs>0));
  assert.equal(lease.weights,product.root);
  const projection = JSON.parse(readFileSync('prism/projection-comparison.json'));
  assert.equal(kappa(readFileSync('prism/projection-comparison.json')),execution.schedule.projectionBenchmark);
  assert.equal(projection.previous,schedule.current);
  const contraction = JSON.parse(readFileSync('prism/contraction-comparison.json'));
  assert.equal(kappa(readFileSync('prism/contraction-comparison.json')),execution.schedule.contractionBenchmark);
  assert.equal(contraction.previous,projection.current);
  const dense = JSON.parse(readFileSync('prism/dense-comparison.json'));
  assert.equal(kappa(readFileSync('prism/dense-comparison.json')), execution.schedule.denseBenchmark);
  assert.equal(dense.previous, contraction.current);
  const index = JSON.parse(readFileSync('prism/index-comparison.json'));
  assert.equal(index.previous,dense.current);
  assert.notEqual(index.previous,index.current);
  assert.equal(index.current, execution.schedule.previousProvider);
  assert.notEqual(index.current, runtime.native.providerSha256);
  assert.equal(index.patch,kappa(readFileSync('native/index.patch')));
  assert.equal(dense.weights, product.root);
  assert.deepEqual(Object.keys(dense.seconds), Object.keys(contraction.seconds));
  for (const row of Object.values(dense.seconds)) {
    for (const side of ['previous','current']) {
      assert.equal(row[side].length, 2);
      assert.ok(row[side].every(t=>Number.isFinite(t) && t>0));
    }
  }
  assert.equal(contraction.weights,product.root);
  assert.deepEqual(Object.keys(contraction.seconds),Object.keys(projection.seconds));
  assert.ok(contraction.quoted.length>0);
  for(const s of contraction.quoted) {
    assert.ok(s.quoted>0 && s.quoteCpu>0);
    assert.ok(s.lanes>s.fused+s.shared && s.fused+s.shared>0);
  }
  assert.equal(projection.weights,product.root);
  assert.equal(projection.lifecycle,schedule.lifecycle);
  assert.ok(projection.decisions.retained>0 && projection.decisions.encoded>0);
  assert.ok(projection.cancellations.length>1 && projection.cancellations.every(c=>c.releasedMs>0));
  const [initial,diverged,uncached]=projection.prefix;
  assert.equal(initial.prompt_tokens_details.cached_tokens,0);
  assert.ok(diverged.prompt_tokens_details.cached_tokens>0);
  assert.equal(uncached.prompt_tokens_details.cached_tokens,0);
  assert.equal(diverged.prompt_tokens,uncached.prompt_tokens);
  assert.deepEqual(Object.keys(projection.seconds),Object.keys(schedule.seconds));
  for (const {current,previous} of Object.values(projection.seconds)) {
    assert.ok(current.length>0 && current.length===previous.length);
    assert.ok([...current,...previous].every(x=>Number.isFinite(x)&&x>=0));
  }
  assert.ok(lease.cancellations.length > 1 && lease.cancellations.every(r=>r.batch>0 && r.batch<lease.promptPositions && r.releasedMs>0));
  for (const key of ['weights','vector','scores','workers']) assert.deepEqual(queries[key],prefill[key]);
  assert.deepEqual(queries.runs.map(r=>r.provider),prefill.runs.map(r=>r.provider));
  assert.ok(queries.runs.every(r=>Number.isFinite(r.promptMs)&&r.promptMs>0));
  assert.notEqual(prefill.previous,prefill.current);
  assert.equal(prefill.weights,product.root);
  assert.deepEqual(prefill.runs.map(r=>r.provider),maps.runs.map(r=>r.provider));
  assert.ok(prefill.runs.every(r=>Number.isFinite(r.promptMs)&&r.promptMs>0));
  assert.equal(maps.weights,product.root);
  assert.deepEqual(maps.runs.map(r=>r.provider),['current','previous','previous','current']);
  assert.ok(maps.runs.every(r=>Number.isFinite(r.promptMs)&&r.promptMs>0));
  assert.notEqual(measurements.previous,measurements.current);
  for (const sample of Object.values(measurements.seconds)) {
    assert.ok(sample.previous.length && sample.previous.length===sample.current.length);
    assert.ok([...sample.previous,...sample.current].every(n=>Number.isFinite(n) && n>=0));
  }
  const check = JSON.parse(readFileSync('prism/verification.json'));
  assert.deepEqual(prefill.vector,{...check.vector,prompt:check.coding.prompt});
  assert.deepEqual(prefill.scores,check.coding.native);
  assert.equal(prefill.workers,check.providers.native.workers);
  assert.deepEqual(maps.scores,check.native);
  assert.deepEqual(maps.vector,check.vector);
  const {weights,scores,runs} = measurements.nativePrompt;
  assert.equal(weights,product.root);
  assert.deepEqual(scores.map(([id])=>id),check.scenarios.cold.scores.map(([id])=>id));
  assert.equal(kappa(readFileSync('prism/products/scores.rs')),rowProgram.scores);
  assert.deepEqual(runs.map(r=>r.provider),['previous','current','current','previous']);
  assert.ok(runs.every(r=>Number.isFinite(r.promptMs) && r.promptMs>0));
});

for (const [name, basis] of [
  ['row-execution','contraction-comparison'],
  ['dense-execution','dense-comparison']
]) test(name + ' preserves uncached scores in both orders', () => {
  const read = name => JSON.parse(readFileSync('prism/'+name+'.json'));
  const report = read('verification');
  const trial = read(name);
  const comparison = read(basis);
  assert.deepEqual(trial.prompt, report.coding.prompt);
  assert.equal(trial.weights, report.weights);
  assert.equal(trial.cache_prompt, false);
  assert.equal(trial.previous, comparison.previous);
  assert.equal(trial.current, comparison.current);
  assert.equal(trial.scores.length, trial.n_predict);
  assert.deepEqual(trial.scores[0], report.coding.native[0]);
  assert.deepEqual(trial.samples.map(s=>s.release), ['previous','current','current','previous']);
  assert.equal(new Set(trial.samples.map(s=>s.scoreSha256)).size,1);
  if (name === 'dense-execution') {
    const reference = read('row-execution');
    assert.deepEqual(trial.scores, reference.scores);
    const shared = reference.samples.find(s => s.provider === trial.previous);
    assert.equal(trial.samples[0].scoreSha256, shared.scoreSha256);
    for (const sample of trial.samples) {
      assert.equal(sample.prefill.lanes, shared.prefill.lanes);
      assert.equal(sample.decode.lanes, shared.decode.lanes);
    }
  }
  const {operators,waits} = graph.facets.desiredState.execution.schedule.partition;
  function check(sample,projection) {
    const {work,synchronization,lanes,fused,shared,quoted,quoteCpu}=sample;
    assert.equal(waits.reduce((n,key)=>n+work[key],0),synchronization);
    assert.ok(operators.every(k=>Number.isSafeInteger(work[k]) && work[k]>=0));
    const legacy=fused+shared+(sample.substituted??0);
    assert.ok(lanes>=legacy);
    if (!projection) assert.ok(legacy>0);
    else {
      // A fully ranked graph has no calls to expert::Run. Count actual
      // leaf decisions separately, without relabeling them as row kernels.
      const {counts:c,spans:s}=projection;
      const {consumers}=graph.facets.desiredState.execution.schedule.routed;
      assert.deepEqual(consumers,['gate','up','down']);
      assert.equal(c.projections,consumers.length*sample.selections);
      assert.equal(c.plansReused,sample.selections);
      assert.equal(c.plans+c.plansReused,c.projections);
      assert.equal(c.hits+c.indexed+c.prepared+c.direct,c.references);
      assert.ok(c.references>0 && c.operandsReused>0);
      assert.ok(s.wallNs>0 && s.wallNs<=work.routed);
      if (!legacy) {
        assert.equal(lanes,0);
        assert.equal(c.direct,0);
      }
    }
    assert.ok(quoted>=0 && quoteCpu>=0);
  }
  for(const sample of trial.samples){
    assert.equal(sample.provider,trial[sample.release]);
    assert.ok(sample.prompt_ms>0 && sample.predicted_ms>0);
    if(sample.release==='current' || name==='dense-execution'){
      check(sample.prefill);
      check(sample.decode);
      assert.ok(sample.prefill.quoted>0);
    }
  }
  assert.ok(report.executionCosts.coding.length && report.executionCosts.control.length);
  // check-qwen runs these two requests last, control before coding.
  const joined=[...report.executionCosts.control,...report.executionCosts.coding];
  const projections=report.projections.slice(-joined.length);
  assert.equal(projections.length,joined.length);
  for(const [i,sample] of joined.entries()){
    check(sample,projections[i]);
    assert.ok(sample.selections>0);
    assert.equal(sample.borrowed,2*sample.selections);
    assert.ok(Number.isSafeInteger(sample.substituted) && sample.substituted>=0);
  }
});
