// Compare the complete executable bytes before a weight is consumed.
// Obtain each activation from the separately executed native layer.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {packetPlan} from '../src/prism/activation-packets.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {museDecoder,qwenRecurrentDecoder} from '../src/prism/decoders.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import operands from '../prism/decoder-operands.json' with {type:'json'};
import layers from '../prism/nonlinear-layers.json' with {type:'json'};
const [references]=process.argv.slice(2);
const guests=['direct','compiled'].map(name=>{
  const code=readFileSync('dist/'+name+'-graph.wasm');
  return {api:new WebAssembly.Instance(new WebAssembly.Module(code)).exports,name,wasm:kappa(code)};
});
assert.equal(guests[0].wasm,layers.guest);
const report={definition:packetPlan().subject,guests:Object.fromEntries(guests.map(g=>[g.name,g.wasm])),
  counts:{},costs:{}};
const digest=createHash('sha256');
function check(tag,x,description){
  assert.ok(x.length>0&&x.length%Float32Array.BYTES_PER_ELEMENT===0);
  const n=x.length/Float32Array.BYTES_PER_ELEMENT;
  const counts=report.counts[description]??={calls:0,words:0,bytes:0};
  const expected=guests[0].api.input_bytes(tag,n);
  assert.ok(expected>0);
  const packets=guests.map(({api,name})=>{
    const {memory}=api,at=api.__heap_base.value>>>0;
    const out=at+x.length+1,end=out+expected;
    assert.equal(api.input_bytes(tag,n),expected);
    assert.equal(api.codec(tag),guests[0].api.codec(tag));
    if(end>memory.buffer.byteLength)memory.grow(Math.ceil((end-memory.buffer.byteLength)/(1<<16)));
    const bytes=new Uint8Array(memory.buffer);
    bytes.set(x,at);
    bytes.fill(name.length,out,end);
    const start=performance.now();
    api.encode_into(tag,n,at,out);
    const time=performance.now()-start;
    const times=report.costs[description]??={};
    times[name]=(times[name]??0)+time;
    return Buffer.from(memory.buffer,out,expected);
  });
  assert.ok(packets[0].equals(packets[1]),description+' packet '+counts.calls);
  counts.calls++;counts.words+=n;counts.bytes+=expected;
  digest.update(packets[0]);
  guests.reverse();
}
for(const [name,build] of Object.entries({qwen:qwenRecurrentDecoder,muse:museDecoder})){
  const {program:{ports,plan},labels}=build().specialize(undefined,nonlinearLaws);
  for(const op of plan){
    if(JSON.parse(op.meaning).primitive!=='dot')continue;
    const {role}=ports.find(p=>p.key===op.sources[0]);
    const {shape:[width],format}=operands[name].weights.find(w=>w.role===role);
    const label=labels[plan.findIndex(p=>p.key===op.sources[1])];
    for(const [position,step] of layers[name].steps.entries()){
      const x=readFileSync(join(references,name,'reference',position+'.'+label));
      assert.equal(kappa(x),step.activations[label].kappa);
      const span=width*Float32Array.BYTES_PER_ELEMENT;
      assert.equal(x.length%span,0);
      for(let at=0;at<x.length;at+=span)check(format==='BF16'?30:format,x.subarray(at,at+span),name+'/'+format);
    }
  }
}
report.digest=digest.digest('hex');
console.log(JSON.stringify(report,null,2));
