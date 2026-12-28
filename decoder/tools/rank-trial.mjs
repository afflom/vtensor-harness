// Compare the actual graph's scores, ordered selections and successors
// to the independent native decoder. The reference supplies no activations.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {inference} from '../src/prism/inference.mjs';
import {observations,encodedArithmetic} from '../src/prism/transition.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {openTrunk} from './import-trunk.mjs';
import profile from '../prism/coverage-profile.json' with {type:'json'};
import trunk from '../prism/trunk.json' with {type:'json'};
import proof from '../prism/planes-trunk.json' with {type:'json'};

const [build,dir]=process.argv.slice(2);
const read=name=>readFileSync(join(dir,name));
const bytes=x=>Buffer.from(x.buffer,x.byteOffset,x.byteLength);
const native=read('values.bin'),evidence=new Map();
const {layers,predictions,expert,slot}=trunk.parameters;
const stages=new Map(trunk.layout.map(({prefix},i)=>[prefix,i]));
let cursor=0;
for(const line of read('operations.txt').toString().trim().split('\n')){
  const [,pos,at,which,index,width]=/^(\d+) (\d+) \w+ "ffn_moe_(probs|topk)-(\d+)" (\d+)/.exec(line);
  const id=Number(index),position=Number(pos);
  const stage=stages.get('blk.'+id+'.');
  assert.ok(stage!==undefined&&id<layers-predictions&&position<proof.steps.length);
  assert.equal(Number(width),which==='probs'?expert:slot);
  assert.equal(Number(at),cursor);
  const key=[position,stage,which==='probs'?'probabilities':'selection'].join();
  assert.ok(!evidence.has(key));
  evidence.set(key,native.subarray(cursor,cursor+Number(width)*4));
  cursor+=Number(width)*4;
}
assert.equal(cursor,native.length);
assert.equal(evidence.size,2*proof.steps.length*(layers-predictions));
assert.equal(identity(await decoderRuntime('.')),runtime);
const module=readFileSync('dist/compiled-graph.wasm'),activation=readFileSync('dist/planes.wasm');
assert.equal(kappa(module),proof.wasm);
assert.equal(kappa(activation),proof.activation);
const files=await openTrunk(build,process.availableMemory());
try{
  const graph=bindQwenText(files.spec,files.read,encodedArithmetic,nonlinearLaws).greedy;
  assert.equal(graph.binding,proof.binding);
  assert.equal(identity(graph.requirements),profile.requirements);
  const family=inference([graph],[files]);
  const host=family.calibrate({module,activation,capacity:process.availableMemory()},request=>{
    assert.equal(request.scope,'comparison');
    assert.equal(request.binding,graph.binding);
    assert.equal(request.requirements,profile.requirements);
    return {...request,signal:files.signal,receipt:identity(proof)};
  },files.signal);
  const steps=[],frames=[];
  let logits;
  const observe=observations(['probabilities','selection','output'],(label,x,stage)=>{
    const key=[steps.length,stage,label].join();
    if(label==='output'){
      assert.equal(logits,undefined);
      logits=bytes(x);
      return;
    }
    assert.ok(evidence.has(key),key);
    assert.ok(bytes(x).equals(evidence.get(key)),key+' differs from native');
    frames.push([key,kappa(bytes(x))]);
    evidence.delete(key);
  });
  const client=host.start(graph,observe,files.signal);
  for(const [position,prior] of proof.steps.entries()){
    const token=position<proof.tokens.length?proof.tokens[position]:steps.at(-1).token;
    assert.equal(token,prior.input);
    const result=client.advance(Uint32Array.of(token));
    assert.equal(result.successor.position,position);
    assert.equal(result.successor.key,prior.successor);
    assert.equal(result.output[0],prior.token);
    assert.equal(kappa(logits),prior.scores);
    assert.ok(logits.equals(read('logits.'+position)));
    steps.push({token:result.output[0],key:result.successor.key,scores:kappa(logits),observations:frames.length});
    logits=undefined;
    console.error(position,frames.length,result.output[0]);
  }
  assert.equal(evidence.size,0);
  client.close();
  host.close();
  assert.equal(host.stats().rows.poolLiveBytes,0);
  writeFileSync(join(dir,'graph.json'),JSON.stringify({runtime,provider:host.provider,binding:graph.binding,
    proof:identity(proof),steps,observations:identity(frames),native:kappa(native)},null,2));
}finally{files.close();}
