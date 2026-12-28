import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {measureWindow} from './measure-normalized.mjs';
import {trial} from './decoder-trial.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {activationGraph,nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {museDecoder,qwenRecurrentDecoder} from '../src/prism/decoders.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {relinearize,moves} from './relinearize.mjs';
import spec from '../prism/decoder-operands.json' with {type:'json'};
import original from '../prism/planes-layers.json' with {type:'json'};

const folder=resolve(process.argv[2]);
const guest=readFileSync('dist/compiled-graph.wasm'),activation=readFileSync('dist/planes.wasm');
const provider=createHash('sha256').update(readFileSync(process.env.PRISM_ACTIVATION_LIBRARY)).digest('hex');
assert.equal(provider,original.provider);
assert.equal(identity(await decoderRuntime('.')),runtime);
assert.equal(kappa(guest),original.guest);
assert.equal(kappa(activation),original.activation);
const wasm=new WebAssembly.Module(guest);
const evidence={runtime,provider,control:identity(original),guest:kappa(guest),activation:kappa(activation),
  reference:identity(['decoder-reference.cpp','trunk-reference.hpp','attention-reference.hpp',
    'activation-reference.hpp','activation-reference.patch','nonlinear-reference.patch'].map(p=>kappa(readFileSync('tools/'+p))))};
assert.equal(evidence.reference,original.reference);
for(const [name,build] of [['qwen',qwenRecurrentDecoder],['muse',museDecoder]]){
  const graph=relinearize(build().specialize(undefined,nonlinearLaws),moves[name]);
  const kernels=activationGraph(activation,process.availableMemory(),nonlinearLaws);
  const expected=original[name],states=[],data=new Map(),authorized=new Set();
  const scope=identity({control:evidence.control,definition:graph.program.definition});
  const lease={scope,capacity:process.availableMemory(),signal:new AbortController().signal,
    authorize:r=>!r.verified&&r.binding===expected.binding&&r.scope===scope&&authorized.has(r.subject),
    get:key=>data.get(key),
    put(key,v){
      if(data.has(key)){assert.deepEqual(data.get(key),v);return false;}
      data.set(key,v);return true;
    }};
  function compare(mode,run,successor,output){
    const i=successor.position;
    assert.equal(successor.key,expected.steps[i].successor);
    authorized.add(successor.key);
    const {address,equivalent,costs}=run.retain(successor,lease);
    if(mode==='expanded'){
      assert.equal(i,states.length);
      states.push({address,equivalent,bytes:costs.writtenBytes});
      return;
    }
    const record=states[i];
    assert.equal(record.address,address);
    assert.equal(record.equivalent,equivalent);
    assert.equal(costs.writtenBytes,0);
    authorized.add(record.address);
    const before=run.stats(),restored=run.restore(record.address,lease);
    assert.equal(restored.resident,false);
    assert.equal(restored.equivalent,record.equivalent);
    assert.deepEqual(restored.successor,successor);
    assert.deepEqual(restored.output,output);
    const after=run.stats();
    assert.equal(after.products,before.products);
    assert.equal(after.reads,before.reads);
    if(before.attention){
      assert.deepEqual(before.attention,after.attention);
      record.attention=before.attention;
    }
    record.restored=restored.costs.readBytes;
    record.products=after.products-before.products;
    record.reads=after.reads-before.reads;
    return restored.successor;
  }
  const report=await trial(join(folder,'layers'),spec,name,graph,wasm,join(folder,'plugin'),
    expected.steps.length,kernels,compare);
  for(const key of ['definition','binding','steps','operands'])assert.deepEqual(report[key],expected[key]);
  const stats=kernels.stats();
  assert.equal(stats.hyper,expected.stats.hyper);
  assert.equal(stats.delta,expected.stats.delta);
  evidence[name]={...report,order:graph.labels,states,stats};
  if(spec[name].config.window){
    evidence[name].window=await measureWindow(join(folder,'layers',name,'reference'),
      spec[name].config,report.steps,kernels,activation);
  }
}
console.log(JSON.stringify(evidence,null,2));
