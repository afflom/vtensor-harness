import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {patchSet} from '../release-contract.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import parent from '../../prism/ordering/result.json' with {type:'json'};
import service from '../../prism/harness-model.json' with {type:'json'};

const {modelKappa,...model}=structuredClone(service);
assert.equal(modelKappa,parent.build.modelKappa);
const {runtime,execution}=model.facets.desiredState;
assert.equal(runtime.patchKappa,parent.build.patchKappa);
const bytes=readFileSync('.local/build/provider/release/libvtensor_backend.so');
assert.equal(runtime.native.providerSha256,createHash('sha256').update(bytes).digest('hex'));
runtime.patchKappa=patchSet();
assert.notEqual(runtime.patchKappa,parent.build.patchKappa);
execution.schedule.previousProvider=runtime.native.providerSha256;
execution.schedule.inputLayout={
  owner:'causal context',dependency:'model, graph configuration and ordered backend types',
  activation:'minimum causal width',extension:'actual admitted demand',
  invalidation:'graph configuration change',residency:'fresh lease before binding',
  source:identity(readFileSync('native/readiness/host.diff','utf8'))
};
writeRecord('prism/harness-model.json',{...model,modelKappa:identity(model)});
