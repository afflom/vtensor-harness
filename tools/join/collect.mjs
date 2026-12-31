// Restrict the published evidence to checked public release fixtures.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {kappa} from '../../node_modules/prism-code/src/blake3.mjs';
import {runtimeAsset} from '../stream/host.mjs';
import {overlap} from '../../.agents/skills/prism-host-performance/scripts/comparison.mjs';
import {checkTeams} from '../workspace/admission.mjs';
import {verifyBrowser} from '../equations/browser.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {rank,folds} from './inspect.mjs';
import control from '../../prism/lanes/result.json' with {type:'json'};

export function concurrent(data,expected){
  checkTeams(data);
  for(const key of ['modelKappa','runtime','checkpointKappa'])assert.equal(data[key],expected[key]);
  for(const key of ['weights','maximum'])assert.equal(data[key],control.teams[key]);
  const traffic=[];
  for(const phase of ['isolated','overlap']){
    assert.equal(data[phase].length,control.teams[phase].length);
    for(const [i,row] of data[phase].entries()){
      const ref=control.teams[phase][i];
      for(const key of ['input','output','graphs'])assert.equal(row[key],ref[key]);
      assert.equal(row.projections.length,row.graphs);
      const stats={};
      for(const {counts,volume} of row.projections){
        assert.equal(counts.references,counts.hits+counts.prefetches);
        for(const name of ['references','hits','prepared','operands','operandsReused'])
          stats[name]=(stats[name]??0)+counts[name];
        stats.sourceBytes=(stats.sourceBytes??0)+volume.encodedBytes+volume.quoteBytes;
      }
      traffic.push({phase,prompt:row.timings.prompt_n,...stats});
    }
  }
  return {order:data.order,traffic,measurements:overlap(data)};
}
if(import.meta.main){
  const [root,dir]=process.argv.slice(2);
  const file=name=>join(root,name);
  const read=name=>readFileSync(file(name));
  const json=name=>JSON.parse(read(name+'.json'));
  const linux=json('native/.local/build/join'),browser=json('web/join');
  const {validation:v,wasm,runs}=json('native/prism/emission');
  const {prismModel,...validation}=v;
  const application={validation,wasm,runs,flow:json('native/prism/flow')};
  assert(v.semanticValid&&v.structuralComplete&&v.complete&&!v.contradictions.length);
  const {runtime,execution}=prismModel.facets.desiredState;
  assert.deepEqual(execution.schedule.join,linux);
  const build={modelKappa:v.modelKappa,checkpointKappa:application.flow.checkpoint.checkpointKappa,
    backend:execution.schedule.routed.backend,
    runtime:kappa(gunzipSync(read('native/.local/build/sea/host.uorc.gz'))),
    provider:runtime.native.providerSha256,patch:runtime.patchKappa,
    executable:createHash('sha256').update(read('native/.local/prism')).digest('hex')};
  const packaged=runtimeAsset(read('native/.local/prism'),{...build,executableSha256:build.executable});
  assert.deepEqual(packaged.asset,read('native/.local/build/sea/host.uorc.gz'));
  assert.equal(kappa(read('native/.local/build/provider/release/libvtensor_backend.so')),build.backend);
  const orders=['isolated','overlap'];
  const trials=(name,expected)=>orders.map(first=>{
    const trial=json(name+'-'+first);
    assert.equal(trial.order[0],first);
    return concurrent(trial,expected);
  });
  const code={linux:['rc11.so','control.so','native/.local/build/provider/release/libvtensor_backend.so'].map(f=>folds(file(f))),
    browser:[await rank(file('web/original.wasm')),await rank(file('web/esm/wasm/wllama.wasm'))]};
  const proof=json('test-browser');
  verifyBrowser(proof,read('web/esm/wasm/wllama.wasm'));
  const pairs=read('browser-trials.jsonl').toString().trim().split('\n').map(line=>JSON.parse(line));
  const checks=Object.fromEntries([...read('native/.local/build/joins.log').toString().matchAll(/^(\w+) checked (\d+)$/gm)]
    .map(([,key,value])=>[key,Number(value)]));
  checks.ranks=Number(read('ranks.log').toString().trim());
  const result={linux,browser,build,application,code,checks,session:json('session'),control:trials('base',control.teams),
    candidate:trials('new',build),restart:json('restart'),proof,pairs};
  mkdirSync(dir,{recursive:true});
  writeRecord(join(dir,'observations.json'),result);
}
