// Keep both executable realizations resident under disjoint grants. Each
// measured pass starts a fresh stream. Reverse order to expose drift.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {inference} from '../src/prism/inference.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {encodedArithmetic} from '../src/prism/transition.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {openTrunk} from './import-trunk.mjs';
import {observePrompt} from './inference-trial.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import direct from '../prism/semantic-trunk.json' with {type:'json'};
import factored from '../prism/factor-trunk.json' with {type:'json'};
import control from '../prism/prompt-demand.json' with {type:'json'};

export async function compareProviders(build,dir,offers){
const variants=Object.entries(offers);
assert.ok(variants.length);
assert.equal(identity(await decoderRuntime('.')),control.runtime);
const reference=kappa(readFileSync('tools/prompt-reference.cpp'));
assert.equal(reference,control.reference);
const files=await openTrunk(build,process.availableMemory());
const sdk=createTelemetry(),providers=[];
try{
  const graph=bindQwenText(files.spec,files.read,encodedArithmetic,nonlinearLaws).greedy;
  const family=inference([graph],[files]);
  const activation=readFileSync('dist/nonlinear.wasm');
  const available=process.availableMemory(),capacity=Math.floor(available/variants.length);
  for(const [name,proof] of variants){
    const module=readFileSync('dist/'+name+'-graph.wasm');
    assert.equal(kappa(module),proof.wasm);
    assert.equal(kappa(activation),proof.activation);
    assert.equal(graph.binding,proof.binding);
    const provider=family.describe(module,activation);
    const receipt=identity(proof);
    const evidence=family.requirements.map(r=>({requirement:r.key,receipt}));
    const host=family.compare({module,activation,provider,capacity,evidence},
      (p,r,id)=>p===provider&&id===receipt&&r.key===identity({relation:r.relation,subject:r.subject}),files.signal);
    providers.push({name,host,provider,receipt});
  }
  const trials=[];
  let expected;
  for(const [phase,order] of [['installation',providers],['forward',providers],['reverse',providers.toReversed()]]){
    for(const {name,host,provider,receipt} of order){
      const observation=observePrompt(host,graph,files,dir,sdk);
      const summary=observation.boundaries.map(({name,position,successor,token,scores,words,products,hits})=>
        ({name,position,successor,token,scores,words,products,hits}));
      expected??=summary;
      assert.deepEqual(summary,expected);
      const {poolPeakBytes,linearBytes}=host.stats().rows;
      trials.push({name,phase,provider,receipt,authority:host.authority,poolPeakBytes,linearBytes,...observation});
    }
  }
  files.close();
  for(const {host} of providers)assert.equal(host.stats().rows.poolLiveBytes,0);
  const {spans}=await sdk.snapshot();
  const attributes=spans.filter(s=>s.name.startsWith('prism.inference.')).map(s=>s.attributes);
  return {runtime:control.runtime,reference,binding:graph.binding,subject:family.subject,
    available,capacity,trials,attributes,checkpoint:files.stats(),released:providers.map(p=>p.host.stats().rows.poolLiveBytes)};
}finally{files.close();await sdk.shutdown();}
}

if(import.meta.main){
  const [build,dir]=process.argv.slice(2);
  console.log(JSON.stringify(await compareProviders(build,dir,{direct,factored}),null,2));
}
