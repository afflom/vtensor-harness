import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {assemble,derivePacking,lowerPacket} from '../tools/derive-packing.mjs';
import {packetPlan,definitions} from '../src/prism/activation-packets.mjs';
import control from '../prism/semantic-trunk.json' with {type:'json'};
import reference from '../prism/nonlinear-layers.json' with {type:'json'};
import trunk from '../prism/packing-trunk.json' with {type:'json'};
import layers from '../prism/packing-layers.json' with {type:'json'};
import trial from '../prism/packing-costs.json' with {type:'json'};

const guests=['direct','compiled'].map(name=>{
  const code=readFileSync('dist/'+name+'-graph.wasm');
  assert.equal(kappa(code),trial.guests[name]);
  return new WebAssembly.Instance(new WebAssembly.Module(code)).exports;
});
function packet(api,tag,x){
  const at=api.__heap_base.value>>>0;
  const offset=at+x.byteLength+1,size=api.input_bytes(tag,x.length);
  assert.ok(size);
  const end=offset+size,{memory}=api;
  if(end>memory.buffer.byteLength)memory.grow(Math.ceil((end-memory.buffer.byteLength)/(1<<16)));
  new Float32Array(memory.buffer,at,x.length).set(x);
  const bytes=new Uint8Array(memory.buffer,offset,size);
  bytes.fill(guests.indexOf(api));
  api.encode_into(tag,x.length,at,offset);
  return Buffer.from(bytes);
}
function compare(tag,x){
  const [direct,compiled]=guests.map(api=>packet(api,tag,x));
  assert.ok(compiled.equals(direct),'packet '+tag+' peak '+x[0]+' / '+x[1]);
}
test('the contraction language determines activation equivalence separately from consumer identity',()=>{
  const {groups,consumers,subject}=packetPlan();
  assert.equal(trial.definition,subject);
  const {ports}=derivePacking();
  assert.equal(groups.size,new Set(Object.values(ports)).size);
  assert.equal(consumers.size,Object.keys(ports).length);
  for(const [a,key] of consumers)for(const [b,other] of consumers)
    assert.equal(ports[a]===ports[b],key===other);
  assert.equal(ports.AffineFive,ports.Indexed);
  assert.notEqual(ports.Symmetric,ports.Explicit);
  assert.notEqual(ports.Bfloat,ports.Plain);
  const alternate={...definitions,expert:{...definitions.expert,code:['nearestAway',definitions.expert.code[1]]}};
  assert.notEqual(packetPlan(alternate).subject,subject);
  assert.notEqual(derivePacking(alternate).ports.Indexed,ports.AffineFour);
  assert.throws(()=>packetPlan({}),/domain/);
  assert.throws(()=>lowerPacket({...definitions.symmetric,scale:['div','inverse','peak']}),/equation/);
  assert.throws(()=>lowerPacket({...definitions.grouped,code:['truncate','lane']}),/equation/);
  assert.throws(()=>lowerPacket({...definitions.grouped,scale:['div','absent','inverse']}),/equation/);
  assert.throws(()=>derivePacking({...definitions,symmetric:definitions.F32}),/equation/);
  const source=assemble(readFileSync('prism/products/encoded-graph.rs','utf8'),derivePacking());
  assert.doesNotMatch(source,/linear::encode_/);
  assert.throws(()=>assemble(source,derivePacking()),/equation/);
});

test('the compiled guest preserves codec aliases, first extrema and every signed byte midpoint',()=>{
  const tags=[0,30,8,12,13,14,18,21];
  for(const tag of tags){
    const [a,b]=guests;
    assert.equal(a.codec(tag),b.codec(tag));
    for(const n of [0,1,31,32,33,255,256,257,512]){
      assert.equal(a.row_bytes(tag,n),b.row_bytes(tag,n));
      assert.equal(a.input_bytes(tag,n),b.input_bytes(tag,n));
    }
    const lanes=256;
    compare(tag,new Float32Array(lanes).fill(-0));
    for(const sign of [1,-1]){
      for(const edge of [0,-1,1]){
        const x=new Float32Array(lanes*2);
        for(let i=0;i<x.length;i++){
          const at=i%(tag===8?32:lanes);
          const value=Math.fround(i%254-126.5);
          const word=new Uint32Array(Float32Array.of(value).buffer);
          word[0]+=edge;
          x[i]=at===0?sign*127:at===1?-sign*127:new Float32Array(word.buffer)[0];
        }
        compare(tag,x);
      }
    }
  }
});

test('binary32 scale and storage boundaries preserve accepted bytes or refuse the source',()=>{
  for(const tag of [8,12]){
    for(let e=-149;e<=127;e++){
      const x=Float32Array.from({length:256},(_,i)=>Math.fround((i%2?-1:1)*(2**e)*(i+1)/256));
      let expected;
      try{expected=packet(guests[0],tag,x);}
      catch(error){
        assert.ok(error instanceof WebAssembly.RuntimeError);
        assert.throws(()=>packet(guests[1],tag,x),WebAssembly.RuntimeError);
        continue;
      }
      assert.ok(packet(guests[1],tag,x).equals(expected),'exponent '+e);
    }
  }
});
test('the packed and ordered numerical domains reproduce independent intermediate and successor evidence',()=>{
  assert.notEqual(trial.guests.direct,trial.guests.compiled);
  assert.equal(trunk.wasm,trial.guests.compiled);
  assert.equal(layers.guest,trunk.wasm);
  assert.deepEqual({...trunk,wasm:control.wasm},control);
  assert.deepEqual({...layers,guest:reference.guest},reference);
  for(const [name,c] of Object.entries(trial.counts)){
    assert.ok(c.calls>0&&c.words>0&&c.bytes>0);
    for(const implementation of Object.keys(trial.guests))assert.ok(trial.costs[name][implementation]>=0);
  }
});

import {identity} from '../src/prism/intent.mjs';
import runs from '../prism/packing-prompt.json' with {type:'json'};
import sample from '../prism/fixed-fresh.json' with {type:'json'};
test('fresh and resident sequences resolve the same outputs under independently admitted projection guests',()=>{
  assert.deepEqual(runs.map(r=>r.name),['direct','compiled','compiled','direct']);
  const providers=new Map();
  for(const run of runs){
    assert.equal(run.runtime,sample.runtime);
    assert.equal(run.binding,sample.binding);
    assert.equal(run.reference,sample.reference);
    assert.deepEqual(run.released,[0]);
    const proof=run.name==='compiled'?trunk:control;
    const receipt=identity(proof);
    const spans=run.attributes.slice();
    assert.deepEqual(run.trials.map(t=>t.phase),['installation','forward','reverse']);
    for(const t of run.trials){
      assert.equal(t.receipt,receipt);
      assert.equal(t.name,run.name);
      if(providers.has(t.name))assert.equal(providers.get(t.name),t.provider);
      providers.set(t.name,t.provider);
      assert.equal(t.clients+t.causalBytes,0);
      assert.ok(t.poolPeakBytes<=run.capacity);
      assert.deepEqual(t.prompt,sample.samples[0].prompt);
      assert.equal(t.boundaries.length,sample.samples[0].boundaries.length);
      for(const [i,b] of t.boundaries.entries()){
        const prior=sample.samples[Number(t.phase!=='installation')].boundaries[i];
        for(const key of ['name','position','successor','token','words','scores','products','hits',
          'transportBytes','authenticationBytes','fixedBytes','verifiedLeafBytes'])
          assert.equal(b[key],prior[key],key);
        const index=spans.findIndex(a=>a['prism.inference.ms']===b.ms&&
          a['prism.inference.successor']===b.successor);
        assert.ok(index>=0);
        const [span]=spans.splice(index,1);
        assert.equal(span['prism.inference.provider'],t.provider);
        assert.equal(span['prism.inference.products'],b.products);
      }
    }
    assert.equal(spans.length,0);
  }
  assert.notEqual(providers.get('direct'),providers.get('compiled'));
});
