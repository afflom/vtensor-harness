// Compare resident IQ3 reads in both visiting orders. Each timed call
// consumes a prepared activation and the same selected encoded rows.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {qwenRecurrentDecoder} from '../src/prism/decoders.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {reductionIdentity} from '../src/prism/contractions.mjs';
import spec from '../prism/decoder-operands.json' with {type:'json'};
import control from '../prism/planes-layers.json' with {type:'json'};
const [dir]=process.argv.slice(2);
const word=Float32Array.BYTES_PER_ELEMENT;
const aligned=n=>Math.ceil(n/word)*word;
function guest(name){
  const bytes=readFileSync('dist/'+name+'-graph.wasm');
  const api=new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  const {memory}=api;
  function prepare(tag,width,rows,data,activation){
    const at=api.__heap_base.value>>>0;
    const x=aligned(at+data.length),packet=x+activation.length;
    const out=aligned(packet+api.input_bytes(tag,width));
    const end=out+rows*word;
    if(memory.buffer.byteLength<end)memory.grow(Math.ceil((end-memory.buffer.byteLength)/65536));
    assert.equal(api.row_bytes(tag,width)*rows,data.length);
    const dst=new Uint8Array(memory.buffer);
    dst.set(data,at);
    dst.set(activation,x);
    api.encode_into(tag,width,x,packet);
    return ordered=>{
      const start=performance.now();
      if(ordered)api.project_ordered_into(tag,width,at,rows,x,out);
      else api.project_into(tag,width,at,rows,packet,out);
      const micros=(performance.now()-start)*1000;
      return {micros,row:Buffer.from(memory.buffer,out,rows*word)};
    };
  }
  return {name,prepare,guest:kappa(bytes),bytes:bytes.length};
}
const guests=['compiled','oriented'].map(guest);
assert.equal(guests[0].guest,control.guest);
const {program:{ports,plan},labels}=qwenRecurrentDecoder().specialize(undefined,nonlinearLaws);
const measurements=[];
for(const [i,p] of plan.entries()){
  if(!p.select||JSON.parse(p.meaning).primitive!=='dot')continue;
  const {role}=ports.find(w=>w.key===p.sources[0]);
  const label=labels[plan.findIndex(op=>op.key===p.sources[1])];
  const {shape:[width,rows,experts],format,sha256}=spec.qwen.weights.find(w=>w.role===role);
  const file=readFileSync(join(dir,role));
  assert.equal(createHash('sha256').update(file).digest('hex'),sha256);
  const digest=createHash('sha256'),encoded=createHash('sha256');
  const order=guests.map(g=>g.name);
  const visits=[...order,...order.toReversed()];
  const passes=visits.map(name=>({name,ordered:0,encoded:0}));
  const size=file.length/experts;
  let calls=0;
  for(const [pos,step] of control.qwen.steps.entries()){
    function read(key){
      const x=readFileSync(join(dir,'reference',pos+'.'+key));
      assert.equal(kappa(x),step.activations[key].kappa);
      return x;
    }
    const target=read(labels[i]),x=read(label);
    const ids=new Map(step.routes).get(p.select.indices);
    assert.ok(x.length===word*width||x.length===word*width*ids.length);
    for(const [slot,id] of ids.entries()){
      const input=x.length===word*width?x:x.subarray(slot*word*width,(slot+1)*word*width);
      const w=file.subarray(id*size,(id+1)*size);
      const methods=new Map(guests.map(g=>[g.name,g.prepare(format,width,rows,w,input)]));
      const expected=target.subarray(slot*word*rows,(slot+1)*word*rows);
      let packed;
      for(const pass of passes){
        const run=methods.get(pass.name);
        const a=run(true);
        assert.ok(expected.equals(a.row));
        pass.ordered+=a.micros;
        const b=run(false);
        packed??=Buffer.from(b.row);
        assert.ok(packed.equals(b.row));
        pass.encoded+=b.micros;
      }
      digest.update(expected);
      encoded.update(packed);
      calls++;
    }
  }
  measurements.push({role,format,width,rows,calls,words:calls*rows,bytes:calls*size,
    ordered:digest.digest('hex'),encoded:encoded.digest('hex'),passes});
}
assert.ok(measurements.length);
console.log(JSON.stringify({runtime:process.version,reductionIdentity,fixture:identity(control),
  operands:identity(spec),guests:guests.map(({name,guest,bytes})=>({name,guest,bytes})),measurements},null,2));
