import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {trial} from './decoder-trial.mjs';
import {activationGraph,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {museDecoder,qwenRecurrentDecoder} from '../src/prism/decoders.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import spec from '../prism/decoder-operands.json' with {type:'json'};
import baseline from '../prism/decoder-comparison.json' with {type:'json'};
import model from '../prism/harness-model.json' with {type:'json'};

const [folder]=process.argv.slice(2);
const guest=readFileSync('dist/direct-graph.wasm'),activation=readFileSync('dist/nonlinear.wasm');
const provider=createHash('sha256').update(readFileSync(process.env.PRISM_ACTIVATION_LIBRARY)).digest('hex');
assert.equal(provider,model.facets.desiredState.runtime.native.providerSha256);
assert.equal(kappa(readFileSync('dist/decoder.wasm')),baseline.wasm);
const wasm=new WebAssembly.Module(guest);
const evidence={control:identity(baseline),provider,guest:kappa(guest),activation:kappa(activation),
  laws:nonlinearLaws,reference:identity(['decoder-reference.cpp','trunk-reference.hpp','attention-reference.hpp',
    'activation-reference.hpp','activation-reference.patch','nonlinear-reference.patch'].map(p=>kappa(readFileSync('tools/'+p))))};
for(const [name,build] of [['qwen',qwenRecurrentDecoder],['muse',museDecoder]]){
  const graph=build().specialize(undefined,nonlinearLaws);
  const kernels=activationGraph(activation,process.availableMemory(),nonlinearLaws);
  const report=await trial(join(folder,'layers'),spec,name,graph,wasm,join(folder,'plugin'),
    baseline[name].steps.length,kernels);
  assert.notEqual(report.binding,baseline[name].binding);
  const stats=kernels.stats();
  assert.ok(stats.rms&&stats.sigmoid&&stats.swiglu&&stats.softmax);
  if(name==='qwen')assert.ok(stats.delta&&stats.hyper);
  evidence[name]={...report,stats};
}
console.log(JSON.stringify(evidence,null,2));
