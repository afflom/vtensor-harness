import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
// These observations were collected by the preceding executable.
import rowRuntime from '../prism/row-runtime.json' with {type:'json'};
const runtime=identity(rowRuntime);
import {derive} from '../tools/derive-contractions.mjs';
import {reductionIdentity} from '../src/prism/contractions.mjs';
import control from '../prism/contraction-costs.json' with {type:'json'};
import costs from '../prism/factor-costs.json' with {type:'json'};
import original from '../prism/semantic-trunk.json' with {type:'json'};
import factored from '../prism/factor-trunk.json' with {type:'json'};
import paired from '../prism/factor-prompt.json' with {type:'json'};

test('every packed byte field survives the wider shift and observation mask',()=>{
  const byte=Uint8Array.BYTES_PER_ELEMENT*8;
  for(let bits=1;bits<=byte;bits++)for(let shift=0;shift+bits<=byte;shift++){
    const mask=(1<<bits)-1;
    for(let word=0;word<=0xffff;word++){
      const isolated=(((word&255)>>>shift)&mask)|(((word>>>(byte+shift))&mask)<<byte);
      if(isolated!==((word>>>shift)&(mask|(mask<<byte))))assert.fail('Cross-byte contamination');
    }
  }
  const code=derive(true);
  assert.match(code,/u16x8_shr/);
  assert.match(code,/factors::read_affine_four/);
  assert.match(code,/factors::read_affine_five/);
  assert.doesNotMatch(code,/factors::read_signed_six/);
  assert.throws(()=>derive('unchecked'));
});
test('SIMD packet extrema preserve signed codes, minimum corrections and both reduction domains',()=>{
  const guests=['direct','factored'].map(name=>{
    const module=readFileSync('dist/'+name+'-graph.wasm');
    assert.equal(kappa(module),costs.guests[name]);
    return new WebAssembly.Instance(new WebAssembly.Module(module)).exports;
  });
  for(const tag of [12,13,14]){
    // Independently vary every packet byte in an alternating sequence
    // and as a uniform plane. The two half sums can exceed i16 together.
    const width=256,n=256,stride=guests[0].row_bytes(tag,width);
    for(const step of [0,1,-1]){
      const w=Buffer.alloc(n*stride);
      for(let row=0;row<n;row++){
        const start=row*stride;
        for(let i=0;i<stride;i++)w[start+i]=row+i*step;
        if(tag===14)w.writeUInt16LE(0xbc00,start+stride-2);
        else{w.writeUInt16LE(0x3c00,start);w.writeUInt16LE(0xbc00,start+2);}
      }
      const x=Float32Array.from({length:width},(_,i)=>(i%2?-1:1)*(i+1));
      const results=guests.map(api=>{
        const at=api.__heap_base.value,scratch=at+w.length;
        const packet=scratch+x.byteLength,out=packet+api.input_bytes(tag,width);
        const end=out+n*Float32Array.BYTES_PER_ELEMENT;
        if(end>api.memory.buffer.byteLength)api.memory.grow(Math.ceil((end-api.memory.buffer.byteLength)/65536));
        const data=Buffer.from(api.memory.buffer);
        w.copy(data,at);
        data.set(new Uint8Array(x.buffer),scratch);
        api.project_ordered_into(tag,width,at,n,scratch,out);
        const snapshots=[Buffer.from(data.subarray(out,end))];
        for(const value of [-128,127]){
          data.writeFloatLE(1,packet);
          data.fill(value,packet+4,packet+4+width);
          for(let pos=packet+4+width;pos<out;pos+=2)data.writeInt16LE(value<0?-32768:32767,pos);
          api.project_into(tag,width,at,n,packet,out);
          snapshots.push(Buffer.from(data.subarray(out,end)));
        }
        return snapshots;
      });
      assert.deepEqual(results[0],results[1]);
    }
  }
});
test('factoring changes the executable while preserving native layer and full-trajectory evidence',()=>{
  assert.equal(costs.equations,reductionIdentity);
  assert.notEqual(costs.guests.direct,costs.guests.factored);
  assert.equal(costs.guests.direct,original.wasm);
  assert.equal(costs.guests.factored,factored.wasm);
  for(const k of ['counts','operands','equations','workload','coefficient'])assert.deepEqual(costs[k],control[k]);
  for(const [format,records] of Object.entries(costs.costs)){
    for(const k of ['rows','weightBytes'])assert.equal(records.direct[k],records.factored[k],format);
  }
  const {wasm,...rest}=factored;
  assert.deepEqual({...rest,wasm:original.wasm},original);
});

test('counterbalanced full prompt measurements have identical demand and numerical results',()=>{
  assert.equal(paired.binding,original.binding);
  assert.equal(paired.runtime,runtime);
  assert.equal(paired.reference,kappa(readFileSync('tools/prompt-reference.cpp')));
  const variants={direct:original,factored};
  const byPhase=phase=>paired.trials.filter(t=>t.phase===phase);
  const order=byPhase('forward').map(t=>t.name);
  assert.deepEqual(order,Object.keys(variants));
  assert.deepEqual(order.toReversed(),byPhase('reverse').map(t=>t.name));
  assert.equal(new Set(paired.trials.map(t=>t.provider)).size,order.length);
  const canonical=t=>t.boundaries.map(({position,successor,token,scores,words,products,hits})=>
    ({position,successor,token,scores,words,products,hits}));
  const spans=paired.attributes.slice();
  for(const t of paired.trials){
    assert.equal(t.receipt,identity(variants[t.name]));
    assert.ok(t.poolPeakBytes<=paired.capacity);
    assert.equal(t.clients+t.causalBytes,0);
    assert.deepEqual(t.prompt,paired.trials[0].prompt);
    assert.deepEqual(canonical(t),canonical(paired.trials[0]));
    for(const b of t.boundaries){
      assert.equal(b.hits,0);
      assert.ok(b.products>0);
      if(t.phase!=='installation')assert.equal(b.transportBytes,0);
      const index=spans.findIndex(s=>s['prism.inference.provider']===t.provider&&
        s['prism.inference.successor']===b.successor&&s['prism.inference.ms']===b.ms);
      assert.ok(index>=0);
      const [span]=spans.splice(index,1);
      assert.equal(span['vtensor.outcome'],'ok');
    }
  }
  assert.equal(spans.length,0);
});

import isolated from '../prism/factor-isolated.json' with {type:'json'};

test('isolated process observations bind the same prompt, outputs and work to each executable',()=>{
  const controls=new Map(paired.trials.map(t=>[t.name,t]));
  const order=[...controls.keys()];
  assert.deepEqual(isolated.map(t=>t.variant),[...order,...order.toReversed()]);
  for(const trial of isolated){
    const source=controls.get(trial.variant);
    assert.equal(trial.provider,source.provider);
    assert.equal(trial.authority,source.authority);
    assert.equal(trial.receipt,source.receipt);
    assert.equal(trial.released,0);
    assert.equal(trial.binding,paired.binding);
    assert.equal(trial.runtime,runtime);
    assert.equal(trial.samples.length,2);
    const [first,second]=trial.samples;
    assert.ok(first.boundaries.some(b=>b.transportBytes>0));
    assert.ok(second.boundaries.every(b=>b.transportBytes===0));
    for(const sample of trial.samples){
      assert.deepEqual(sample.prompt,source.prompt);
      assert.equal(sample.clients+sample.causalBytes,0);
      assert.ok(sample.rss>0&&sample.usage.userCPUTime>0);
      assert.ok(Number.isSafeInteger(sample.usage.majorPageFault));
      assert.equal(sample.boundaries.length,source.boundaries.length);
      for(const [i,b] of sample.boundaries.entries()){
        for(const k of ['name','position','successor','token','scores','words','products','hits'])
          assert.equal(b[k],source.boundaries[i][k],k);
        assert.ok(b.live<=b.grant&&b.grant<=trial.capacity);
        assert.ok(trial.attributes.some(a=>a['prism.inference.provider']===trial.provider&&
          a['prism.inference.successor']===b.successor&&a['prism.inference.ms']===b.ms&&
          a['vtensor.outcome']==='ok'));
      }
    }
  }
});
