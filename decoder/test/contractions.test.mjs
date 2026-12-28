import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {compose,bindTransition,contractRows} from '../src/prism/transition.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {rowImplementation} from '../src/prism/rows.mjs';
import {arithmetic} from '../src/prism/decoders.mjs';
import {coefficientReduction,coefficientViews} from '../src/prism/contractions.mjs';
import {derive,lowerContraction,lowerCoefficients} from '../tools/derive-contractions.mjs';
import {contracts,reductionIdentity,encodedArithmetic} from '../src/prism/contractions.mjs';
import {identity} from '../src/prism/intent.mjs';
import {qwenRecurrentDecoder,museDecoder} from '../src/prism/decoders.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import trial from '../prism/contraction-costs.json' with {type:'json'};
import operands from '../prism/decoder-operands.json' with {type:'json'};
import layers from '../prism/nonlinear-layers.json' with {type:'json'};
import full from '../prism/semantic-trunk.json' with {type:'json'};
import control from '../prism/transport-control.json' with {type:'json'};

test('reduction expressions bind typed input, ordered accumulation and readout',()=>{
  assert.equal(derive(),readFileSync('prism/products/contractions.rs','utf8'));
  assert.equal(trial.equations,reductionIdentity);
  assert.equal(full.contraction,encodedArithmetic);
  assert.throws(()=>lowerCoefficients('AffineFour',coefficientViews.SignedSix,coefficientReduction),/Invalid/);
  assert.throws(()=>lowerCoefficients('Plain','value',{state:{total:['add32','total','activation']},output:'total'}),/Invalid/);
  const wide=contracts.F32.programs.Plain;
  for(const [mode,law] of [
    ['Undeclared',wide],['Plain',{...wide,output:'total'}],['Plain',{...wide,output:'zero'}],
    ['Plain',{...wide,state:{total:['add64','total','activation']}}],
    ['AffineFour',contracts.grouped.programs.SignedSix],['Indexed',wide]
  ])assert.throws(()=>lowerContraction(mode,law),/Invalid contraction/);
});
const modules=Object.entries(trial.guests).map(([name,digest])=>{
  const data=readFileSync('dist/'+name+'-graph.wasm');
  assert.equal(kappa(data),digest);
  return new WebAssembly.Module(data);
});
test('all packed domains agree on signed extremes, subnormals, scale and plane boundaries',()=>{
  const guests=modules.map(mod=>new WebAssembly.Instance(mod).exports);
  const original=new WebAssembly.Instance(new WebAssembly.Module(readFileSync('dist/decoder.wasm'))).exports;
  assert.equal(guests.length,2);
  for(const [tag,block] of [[0,1],[30,1],[8,32],[12,256],[13,256],[14,256],[18,256],[21,256]]){
    const scales=[0,0x8000,1,0x3c00,0xbc00,0x7bff];
    const n=block*scales.length;
    const pitch=guests[0].row_bytes(tag,block);
    const w=Buffer.alloc(pitch*scales.length);
    for(const [i,scale] of scales.entries()){
      const offset=pitch*i;
      for(let j=0;j<pitch;j++)w[offset+j]=(j+i)*(i%2?1:-1);
      if(tag===0)w.writeFloatLE((i%2?-1:1)*scale,offset);
      else if(tag===30)w.writeUInt16LE(scale,offset);
      else {
        w.writeUInt16LE(scale,tag===14?offset+pitch-2:offset);
        if(tag===12||tag===13)w.writeUInt16LE(scales.at(-1-i),offset+2);
      }
    }
    const x=Float32Array.from({length:n},(_,i)=>(i%2?-1:1)*(i%block+1)/block);
    const results=guests.map(api=>{
      const at=api.__heap_base.value>>>0,scratch=Math.ceil((at+w.length)/4)*4;
      api.memory.grow(Math.ceil((w.length+2*x.byteLength+api.input_bytes(tag,n))/65536));
      const memory=new Uint8Array(api.memory.buffer);
      memory.set(w,at);memory.set(new Uint8Array(x.buffer),scratch);
      api.encode(tag,n,scratch);
      const p=api.project(tag,n,at,1,scratch);
      if(api===guests[1]){
        const expected=memory.slice(p,p+4);
        const packet=scratch+x.byteLength;
        // The result now occupies the dead source staging span.
        api.encode_into(tag,n,scratch,packet);
        api.project_into(tag,n,at,1,packet,scratch);
        assert.deepEqual(memory.slice(scratch,scratch+4),expected);
      }
      if(block>1)assert.equal(api.row_bytes(tag,n-1),0);
      assert.equal(api.row_bytes(-1,n),0);
      assert.throws(()=>api.project(tag,n,at,1,at),WebAssembly.RuntimeError);
      assert.throws(()=>api.project(tag,n,at,0xffffffff,scratch),WebAssembly.RuntimeError);
      return memory.slice(p,p+4);
    });
    assert.deepEqual(results[0],results[1],String(tag));
    const ordered=[original,guests[1]].map(api=>{
      const at=api.__heap_base.value>>>0,scratch=Math.ceil((at+w.length)/4)*4;
      if(scratch+x.byteLength+4>api.memory.buffer.byteLength)
        api.memory.grow(Math.ceil((scratch+x.byteLength+4-api.memory.buffer.byteLength)/65536));
      const memory=new Uint8Array(api.memory.buffer);
      memory.set(w,at);
      memory.set(new Uint8Array(x.buffer),scratch);
      const p=api===original?api.project(at,tag,n,1,scratch):api.project_ordered(tag,n,at,1,scratch);
      assert.equal(p,scratch+x.byteLength);
      if(api!==original){
        const expected=memory.slice(p,p+4);
        memory.fill(0,p,p+4);
        api.project_ordered_into(tag,n,at,1,scratch,p);
        assert.deepEqual(memory.slice(p,p+4),expected);
      }
      return memory.slice(p,p+4);
    });
    assert.deepEqual(ordered[0],ordered[1],'ordered '+tag);
    const direct=guests[1],at=direct.__heap_base.value>>>0;
    assert.throws(()=>direct.project_ordered(tag,n,at,1,at),WebAssembly.RuntimeError);
    assert.throws(()=>direct.project_ordered(tag,n,at,0xffffffff,at+4),WebAssembly.RuntimeError);
    assert.throws(()=>direct.project_ordered(tag,n,at,1,at+w.length+1),WebAssembly.RuntimeError);
  }
});
test('every disclosed projection has a paired executable comparison',()=>{
  assert.equal(trial.guests.encoded,control.wasm);
  assert.equal(trial.guests.direct,full.wasm);
  assert.equal(trial.guests.direct,layers.guest);
  assert.equal(trial.coefficient,kappa(readFileSync('dist/decoder.wasm')));
  assert.equal(trial.workload,identity(layers));
  assert.equal(trial.operands,identity(operands));
  const totals={};
  for(const [name,build] of Object.entries({qwen:qwenRecurrentDecoder,muse:museDecoder})){
    const {program:{plan,ports},labels}=build().specialize(undefined,nonlinearLaws);
    const expected=[];
    for(const [i,p] of plan.entries()){
      if(JSON.parse(p.meaning).primitive!=='dot')continue;
      const {role}=ports.find(w=>w.key===p.sources[0]);
      const {format,bytes,shape:[,rows=1,count=1]}=operands[name].weights.find(w=>w.role===role);
      const copies=layers[name].steps.reduce((n,s)=>n+(p.select?new Map(s.routes).get(p.select.indices).length:1),0);
      const record=totals[format]??={rows:0,weightBytes:0};
      record.rows+=rows*copies;
      record.weightBytes+=bytes/count*copies;
      expected.push({format,label:labels[i],words:rows*copies});
    }
    assert.deepEqual(trial.counts[name].map(({sha256,coefficientSha256,...record})=>{
      assert.match(coefficientSha256,/^[a-f0-9]{64}$/);
      assert.match(sha256,/^[a-f0-9]{64}$/);
      return record;
    }),expected);
  }
  for(const [format,amounts] of Object.entries(totals)){
    const {direct,coefficient}=trial.ordered[format];
    assert.equal(direct.weightBytes,0);
    assert.equal(direct.avoidedBytes,amounts.weightBytes);
    assert.equal(coefficient.avoidedBytes,0);
    assert.equal(coefficient.weightBytes,amounts.weightBytes);
    for(const sample of [coefficient,direct]){
      assert.equal(sample.rows,amounts.rows);
      assert.ok(sample.projectMs>=0&&Number.isFinite(sample.projectMs));
    }
    for(const name of Object.keys(trial.guests)){
      const {placementMs,encodeMs,projectMs,...units}=trial.costs[format][name];
      assert.deepEqual(units,amounts);
      assert.ok([placementMs,encodeMs,projectMs].every(ms=>Number.isFinite(ms)&&ms>=0));
    }
  }
});

test('one physical row serves two independently admitted reductions with distinct answers',()=>{
  const instance=()=>new WebAssembly.Instance(new WebAssembly.Module(readFileSync('dist/direct-graph.wasm'))).exports;
  const api=instance();
  const laws=[encodedArithmetic,arithmetic];
  const dot=contractRows(api,api.memory.buffer.byteLength,laws);
  const data=Uint16Array.of(0x4e80,0x3f80,0x4e80);
  let reads=0;
  const w={format:'BF16',address:kappa(new Uint8Array(data.buffer)),bytes:data.byteLength,shape:[3,1],
    read:(at,n)=>{reads++;return new Uint8Array(data.buffer,at,n);}};
  const x=Float32Array.of(1,1,-1);
  assert.throws(()=>dot(w,x),/Unbound projection/);
  assert.equal(reads,0);
  const evaluate=(weight,law)=>dot(weight,x,undefined,undefined,undefined,law)[0];
  assert.equal(evaluate(w,arithmetic),0);
  assert.equal(evaluate({...w,format:30},encodedArithmetic),1);
  assert.equal(evaluate(w,arithmetic),0);
  assert.equal(reads,1);
  assert.equal(dot.stats().avoidedBytes,2*data.byteLength);
  assert.throws(()=>evaluate(w,'unadmitted'),/Unbound projection/);
  dot.close();
  assert.equal(dot.stats().poolLiveBytes,0);
  const before=contractRows(instance(),api.memory.buffer.byteLength,arithmetic);
  assert.throws(()=>before(w,x,undefined,undefined,undefined,encodedArithmetic),/Unbound projection/);
  before.close();
});

test('a composed graph binds the exact set of numerical laws to its executable authority',()=>{
  const template=museDecoder();
  const weights=new Map(template.program.ports.map(p=>{
    const shape=p.axes.map(()=>2);
    const data=shape.length===1?Float32Array.of(0,0):Float32Array.of(1.003,-0.77,0.6,0.73);
    return [p.role,{format:0,shape,bytes:data.byteLength,address:kappa(new Uint8Array(data.buffer)),
      read:(i,n)=>new Uint8Array(data.buffer,i,n)}];
  }));
  const config={h:2,ff:2,d:2,heads:1,groups:1,k:2,q:2,epsilon:1e-5,postEpsilon:1e-8,
    queryScale:1,theta:1,initial:[null,null],window:2};
  const laws=[arithmetic,encodedArithmetic];
  const stages=laws.map(l=>bindTransition(template.specialize(l),config,weights));
  const graph=compose(stages);
  const module=readFileSync('dist/direct-graph.wasm');
  const make=(binary,law)=>{
    const w=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(binary))).exports;
    return contractRows(w,w.memory.buffer.byteLength,law);
  };
  const separate=[make('dist/decoder.wasm',arithmetic),make('dist/encoded-graph.wasm',encodedArithmetic)];
  assert.throws(()=>graph.probe(separate[0]),/Incompatible contraction/);
  const individual=stages.map((stage,i)=>stage.probe(separate[i]));
  const controller=new AbortController();
  const address=arithmetic=>identity({binding:graph.binding,arithmetic,wasm:kappa(module),rowImplementation,runtime});
  const provider=address(laws.toSorted());
  const trusted=new Map(graph.requirements.map(r=>[r.key,identity({test:provider,key:r.key})]));
  const verify=(p,r,receipt)=>p===provider&&trusted.get(r.key)===receipt;
  const open=id=>graph.session({module,provider:id,capacity:separate[0].stats().linearBytes,
    evidence:[...trusted].map(([requirement,receipt])=>({requirement,receipt}))},verify,undefined,controller.signal);
  assert.throws(()=>open(address(arithmetic)),/Unverified/);
  const together=open(provider);
  const prior=[];
  let history;
  for(const x of [Float32Array.of(1.1,2.2),Float32Array.of(-2.3,1.25)]){
    const expected=individual.reduce((input,run,i)=>{
      const {output,successor}=run(input,prior[i]);
      prior[i]=successor;
      return output;
    },x);
    const actual=together(x,history);
    assert.deepEqual(actual.output,expected);
    history=actual.successor;
  }
  assert.ok(together.stats().reads<separate.reduce((s,r)=>s+r.stats().reads,0));
  controller.abort();
  assert.equal(together.stats().poolLiveBytes,0);
  for(const dot of separate)dot.close();
});

test('independent packet and output spans enforce guest bounds, aliasing and all three exports',()=>{
  const api=new WebAssembly.Instance(modules[1]).exports;
  const at=api.__heap_base.value>>>0;
  const width=32,bytes=width*4,tag=8;
  const input=at+bytes,packet=at+2*bytes,out=at+3*bytes;
  api.memory.grow(1);
  const x=new Float32Array(api.memory.buffer,input,width);
  x.fill(1);
  api.encode_into(tag,width,input,packet);
  const prepared=new Uint8Array(api.memory.buffer,packet,api.input_bytes(tag,width)).slice();
  x.fill(42);
  new Uint8Array(api.memory.buffer,at,prepared.length).set(prepared);
  api.project_into(tag,width,at,1,packet,out);
  assert.ok(new Float32Array(api.memory.buffer,out,1)[0]>0);
  assert.deepEqual(new Uint8Array(api.memory.buffer,packet,prepared.length),prepared);
  for(const ptr of [at,packet,out+1,api.memory.buffer.byteLength]){
    for(const kind of [api.project_into,api.project_ordered_into])
      assert.throws(()=>kind(tag,width,at,1,packet,ptr),WebAssembly.RuntimeError);
  }
  assert.throws(()=>api.encode_into(tag,width,input,input+1),WebAssembly.RuntimeError);
  assert.throws(()=>api.project_into(tag,width,at,0xffffffff,packet,out),WebAssembly.RuntimeError);
  for(const port of ['encode_into','project_into','project_ordered_into'])
    assert.throws(()=>contractRows({...api,[port]:undefined},bytes,encodedArithmetic),/Incomplete projection ABI/);
});

test('one-row execution releases source staging before weight materialization',()=>{
  const api=new WebAssembly.Instance(modules[1]).exports;
  const width=32,tag=8,rows=5,stride=api.row_bytes(tag,width);
  const packet=api.input_bytes(tag,width);
  const budget=packet+3+Math.max(width*4,stride+4);
  const raw=Buffer.alloc(rows*stride);
  for(let i=0;i<rows;i++){
    raw.writeUInt16LE(0x3c00,i*stride);
    raw.fill(i+1,i*stride+2,(i+1)*stride);
  }
  const source={format:tag,shape:[width,rows],address:kappa(raw),extent:stride,bytes:raw.byteLength,
    read:(at,n)=>raw.subarray(at,at+n)};
  const x=Float32Array.from({length:width},(_,i)=>(i+1)/width);
  const run=(mod,room)=>{
    const dot=contractRows(new WebAssembly.Instance(mod).exports,room,encodedArithmetic);
    const y=dot(source,x);
    const costs=dot.stats();
    assert.ok(costs.poolPeakBytes<=room);
    assert.equal(costs.activations,1);
    assert.equal(costs.reads,rows);
    dot.close();
    assert.equal(dot.stats().poolLiveBytes,0);
    return y;
  };
  assert.deepEqual(run(modules[1],budget),run(modules[0],api.memory.buffer.byteLength));
  const small=contractRows(api,budget-1,encodedArithmetic);
  assert.throws(()=>small(source,x),/Insufficient residency/);
  small.close();
});

test('output heights and row transfers vary independently of a shared activation',()=>{
  const config={h:4,ff:8,d:2,heads:3,groups:1,q:6,k:2,epsilon:1e-5,postEpsilon:1e-6,
    queryScale:1,theta:100,initial:[null,null],window:null};
  const graph=museDecoder();
  const weights=new Map(graph.program.ports.map(p=>{
    const shape=p.axes.map(i=>config[graph.axes[graph.program.axisOrder[i]]]);
    const data=Float32Array.from({length:shape.reduce((a,b)=>a*b)},(_,i)=>
      shape.length===1?0:Math.sin(i+p.index+1));
    const bytes=new Uint8Array(data.buffer);
    return [p.role,{format:0,shape,bytes:bytes.byteLength,address:kappa(bytes),read:(i,n)=>bytes.subarray(i,i+n)}];
  }));
  // BF16 and F32 packets have the same length. Only the ordered law
  // admits the identical input bytes for these two weight encodings.
  for(const mixed of [false,true])for(const law of [arithmetic,encodedArithmetic]){
    if(mixed){
      const key='self_attn.k_proj.weight',w=weights.get(key);
      if(w.format===0){
        const bits=new Uint32Array(w.read(0,w.bytes).buffer);
        const raw=new Uint8Array(Uint16Array.from(bits,x=>x>>>16).buffer);
        weights.set(key,{shape:w.shape,format:30,bytes:raw.byteLength,address:kappa(raw),
          read:(i,n)=>raw.subarray(i,i+n)});
      }
    }
    const separate=Number(mixed&&law===encodedArithmetic);
    const reference=law===arithmetic?new WebAssembly.Module(readFileSync('dist/decoder.wasm')):modules[0];
    const exec=mod=>{
      const guest=new WebAssembly.Instance(mod).exports;
      let resolutions=0;
      const dot=contractRows({...guest,row_bytes(...args){resolutions++;return guest.row_bytes(...args);}},
        guest.memory.buffer.byteLength,law);
      const run=bindTransition(graph.specialize(law),config,weights).probe(dot);
      const first=run(Float32Array.of(1,2,3,4));
      const before=run.stats();
      assert.equal(before.products,8);
      assert.equal(before.activationHits,4-separate);
      assert.equal(before.shapeIndependentHits,2);
      assert.equal(before.activations,4+separate);
      const layouts=resolutions;
      assert.equal(layouts,before.products);
      // Equal zero scales across independent ports use one immutable operand.
      assert.equal(before.reads,new Set([...weights.values()].map(w=>w.address)).size);
      const second=run(Float32Array.of(4,3,2,1),first.successor);
      assert.equal(run.stats().reads,before.reads);
      assert.equal(resolutions,layouts);
      assert.equal(run.stats().activations,2*before.activations);
      dot.close();
      return [first,second];
    };
    assert.deepEqual(exec(modules[1]),exec(reference));
  }
});
