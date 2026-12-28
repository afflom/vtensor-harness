// Compare the generated direct guest, the augmented guest, publication
// and independent reads on native layer inputs. Poison the encoded rows
// and use a different activation before reading a published view again.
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
    const rank=out+rows*word;
    const stride=api.rank_stride?.(tag,width)??0;
    const end=rank+rows*stride;
    if(memory.buffer.byteLength<end)memory.grow(Math.ceil((end-memory.buffer.byteLength)/65536));
    assert.equal(api.row_bytes(tag,width)*rows,data.length);
    const dst=new Uint8Array(memory.buffer);
    dst.set(data,at);
    dst.set(activation,x);
    api.encode_into(tag,width,x,packet);
    if(stride)assert.ok(stride%word===0);
    return (mode,other)=>{
      if(other){
        dst.fill(0,at,at+data.length);
        dst.set(other,x);
        api.encode_into(tag,width,x,packet);
      }
      const start=performance.now();
      if(mode==='ordered')api.project_ordered_into(tag,width,at,rows,x,out);
      else if(mode==='publish'||mode==='read')api.rank_into(tag,width,mode==='publish'?at:0,rank,rows,packet,out);
      else api.project_into(tag,width,at,rows,packet,out);
      const micros=(performance.now()-start)*1000;
      return {micros,row:Buffer.from(memory.buffer,out,rows*word)};
    };
  }
  return {name,prepare,guest:kappa(bytes),bytes:bytes.length};
}
const guests=['compiled','ranked'].map(guest);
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
  const passes=['encoded','direct','publish','read','changed'].map(name=>({name,micros:0}));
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
      const reference=methods.get('compiled'),candidate=methods.get('ranked');
      assert.ok(expected.equals(reference('ordered').row));
      assert.ok(expected.equals(candidate('ordered').row));
      const packed=Buffer.from(reference('encoded').row);
      const other=Buffer.from(input);
      for(let j=0;j<other.length;j+=word)other.writeFloatLE(-input.readFloatLE(j),j);
      const verified=Buffer.from(guests[0].prepare(format,width,rows,w,other)('encoded').row);
      for(const pass of passes){
        const b=pass.name==='encoded'?guests[0].prepare(format,width,rows,w,input)('encoded'):
          pass.name==='changed'?candidate('read',other):candidate(pass.name);
        assert.ok((pass.name==='changed'?verified:packed).equals(b.row));
        pass.micros+=b.micros;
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
