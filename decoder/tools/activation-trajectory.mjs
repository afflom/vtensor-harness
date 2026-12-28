// Compare complete encoded execution with an independently composed
// reference using the packaged vTensor activation backend.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {activationGraph,activationLaws} from '../src/prism/activation-graph.mjs';
import {compareTrunk} from './trunk-trial.mjs';
import {encodedProvider} from './encoded-provider.mjs';
import {contractRows,encodedArithmetic} from '../src/prism/transition.mjs';
import model from '../prism/harness-model.json' with {type:'json'};
import encoded from '../prism/encoded-comparison.json' with {type:'json'};
import native from '../prism/trunk-native.json' with {type:'json'};

const [build,dir,mode,lib]=process.argv.slice(2);
assert.ok(['provider','encoded'].includes(mode));
const portable=mode==='provider';
const plugin=createHash('sha256').update(readFileSync(process.env.PRISM_ACTIVATION_LIBRARY)).digest('hex');
assert.equal(plugin,model.facets.desiredState.runtime.native.providerSha256);
const samples=[];
const first=join(dir,'first');
mkdirSync(first,{recursive:true});
const report=await compareTrunk(build,dir,join(dir,'profile'),mode,()=>{
  const capacity=process.availableMemory();
  const kernels=activationGraph(readFileSync('dist/activation-graph.wasm'),capacity);
  const bytes=portable?readFileSync('dist/encoded-graph.wasm'):undefined;
  const {rows,contraction}=portable?{
    rows:contractRows(new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports,capacity,encodedArithmetic),
    contraction:encodedArithmetic
  }:encodedProvider(join(dir,'encoded.node'),lib,capacity);
  assert.equal(contraction===encoded.contraction,!portable);
  return {provider:rows,capacity,kernels,laws:activationLaws,observeStep(pos,stage,label,result){
    if(pos===0&&stage===1)writeFileSync(join(first,label),new Uint8Array(result.buffer,result.byteOffset,result.byteLength));
  },observeScores(scores,i){
    const {native:token,logprob}=native.rows[i];
    const high=scores.reduce((a,b)=>Math.max(a,b),-Infinity);
    const value=scores[token]-high-Math.log(scores.reduce((s,x)=>s+Math.exp(x-high),0));
    samples.push({token,value,logprob});
  },proof(base){
    const sources=['activation-reference.hpp','activation-reference.patch','dot-profile.patch',
      ...portable?['provider-product.patch','provider-product.hpp']:['dot-profile.hpp']]
      .map(p=>kappa(readFileSync('tools/'+p)));
    const stats=kernels.stats();
    assert.ok(stats.delta&&stats.rms&&stats.sigmoid);
    return {reference:identity({base,sources}),contraction,plugin,...(portable?{wasm:kappa(bytes)}:{}),activation:kernels.implementation,
      laws:activationLaws,stats,control:identity(encoded),native:identity(native)};
  }};
});
assert.notEqual(report.binding,encoded.binding);
assert.equal(report.steps.length,encoded.steps.length);
assert.equal(samples.length,report.steps.length);
let same=true;
for(const [i,s] of report.steps.entries()){
  const original=encoded.steps[i];
  if(portable&&i===0){
    assert.ok(s.words>original.words&&s.observations>original.observations);
  }else{
    assert.equal(s.words,original.words);
    assert.equal(s.observations,original.observations);
  }
  same=same&&s.input===native.rows[i].input;
  samples[i].samePrefix=same;
}
console.log(JSON.stringify({...report,samples},null,2));
