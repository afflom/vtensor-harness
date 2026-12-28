import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindMuseText,generate} from '../src/prism/text.mjs';
import {lower} from '../src/prism/transform.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {rowImplementation} from '../src/prism/rows.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {museDecoder,qwenRecurrentDecoder,arithmetic} from '../src/prism/decoders.mjs';
import {bindTransition,contractRows} from '../src/prism/transition.mjs';
import operands from '../prism/decoder-operands.json' with {type:'json'};
import report from '../prism/decoder-comparison.json' with {type:'json'};
import model from '../prism/harness-model.json' with {type:'json'};
import muse from '../prism/muse/architecture.json' with {type:'json'};
import headers from '../prism/muse/headers.json' with {type:'json'};
import qwen from '../prism/qwen.json' with {type:'json'};

const module=readFileSync('dist/decoder.wasm');
const guest=new WebAssembly.Module(module);
const instantiate=()=>new WebAssembly.Instance(guest).exports;
const wasm=instantiate();
const scratch=(width,rows)=>(width+rows+1)*Float32Array.BYTES_PER_ELEMENT-1;
const project=contractRows(wasm,wasm.memory.buffer.byteLength);
const read=path=>kappa(readFileSync(path));

test('the two independent checkpoints use a shared numerical definition and explicit state outputs',()=>{
  assert.equal(report.wasm,kappa(module));
  assert.equal(report.reference,identity([read('tools/decoder-reference.cpp'),read('tools/attention-reference.hpp'),read('tools/trunk-reference.hpp')]));
  assert.equal(report.layer,operands.layer);
  assert.equal(report.arithmetic,arithmetic);
  const operations=new Set();
  for(const [name,graph] of [['qwen',qwenRecurrentDecoder()],['muse',museDecoder()]]){
    const {weights,config}=operands[name],actual=report[name];
    const files=name==='muse'?headers.files:qwen.shards;
    const inputs=new Map(weights.map(w=>{
      assert.ok(files.some(f=>f.sha256===w.source&&w.offset+w.bytes<=(f.size??f.bytes)));
      assert.equal(w.address,identity({sha256:w.source,offset:w.offset,bytes:w.bytes}));
      return [w.role,w];
    }));
    const bound=bindTransition(graph,config,inputs);
    assert.equal(bound.binding,actual.binding);
    assert.equal(identity(bound.requirements),actual.requirements);
    assert.equal(weights.length,actual.operands);
    assert.equal(graph.program.definition,actual.definition);
    const {program}=graph;
    assert.deepEqual(program.successors,actual.successors);
    assert.equal(program.successors.length,program.inputs.filter(i=>i.kind==='state').length);
    for(const op of program.plan)if(JSON.parse(op.meaning).primitive==='dot')operations.add(op.operation);
    if(name==='muse')assert.equal(actual.definition,muse.templates.find(t=>t.name==='decoder').definition);
    const labels=graph.labels.filter((_,i)=>!['keys','values','append'].includes(JSON.parse(program.plan[i].meaning).primitive));
    if(name==='muse')labels.push('state.key','state.value');
    assert.ok(actual.steps.length>operands.qwen.config.kernel);
    let previous=null;
    for(const [position,row] of actual.steps.entries()){
      assert.deepEqual(Object.keys(row.activations).sort(),labels.toSorted());
      assert.equal(row.predecessor,previous);
      for(const {words,kappa} of Object.values(row.activations)){
        assert.ok(Number.isSafeInteger(words)&&words>0);
        assert.match(kappa,/^blake3:[0-9a-f]{64}$/);
      }
      const routes=program.plan.flatMap((op,i)=>{
        if(!program.plan.some(p=>p.select?.indices===op.key))return [];
        const ordinals=row.routes.find(([key])=>key===op.key)[1];
        assert.equal(ordinals.length,config.slot);
        assert.equal(new Set(ordinals).size,config.slot);
        assert.ok(ordinals.every(n=>Number.isSafeInteger(n)&&n>=0&&n<config.expert));
        const ids=Uint32Array.from(ordinals);
        assert.equal(kappa(new Uint8Array(ids.buffer)),row.activations[graph.labels[i]].kappa);
        return [[op.key,ordinals]];
      });
      assert.deepEqual(routes,row.routes);
      assert.equal(row.output,row.activations[graph.labels.at(-1)].kappa);
      assert.equal(row.successor,identity({binding:bound.binding,position,predecessor:previous,
        activation:row.input,routes}));
      previous=row.successor;
    }
  }
  assert.equal(operations.size,1);
});

test('one WASM operation handles dense, selected, broadcast and independent activations',()=>{
  const w=Float32Array.of(1,2,3,4,5,6,7,8);
  const operand={address:identity([...w]),shape:[2,2,2],format:0,bytes:w.byteLength,read:(at,n)=>new Uint8Array(w.buffer,at,n)};
  const x=Float32Array.of(3,2);
  assert.deepEqual([...project({...operand,shape:[2,2],bytes:16},x)],[7,17]);
  assert.deepEqual([...project(operand,x,[1,0])],[27,37,7,17]);
  assert.deepEqual([...project(operand,Float32Array.of(3,2,1,0),[1,0])],[27,37,1,3]);
  assert.throws(()=>project(operand,x),/selection/);
  assert.throws(()=>project(operand,x,[2]),/selected/);
  assert.throws(()=>project(operand,x,[0,0]),/selected/);
  assert.throws(()=>project({...operand,format:100},x,[0]),/matrix/);
});

test('state outputs have one causal writer, separate from the value root',()=>{
  const spec={axes:[],inputs:[{domain:0,axes:[]},{domain:1,axes:[]}],weights:[],codecs:[],
    domains:[{kind:'number',semantics:'binary32'},{kind:'state',semantics:'prefix'}],
    operators:Object.fromEntries([0,1].map(i=>[i,{semantics:'map',relation:'pointwise',inputs:[0],
      output:i,equivalences:[],requires:['test']}])),
    steps:[{op:1,args:[{input:0}],state:[1]},{op:0,args:[{input:0}]}],
    successors:[{input:1,step:0}]};
  const a=lower(spec);
  assert.notEqual(a.definition,a.plan.at(-1).key);
  for(const successors of [[],[...spec.successors,...spec.successors],[{input:1,step:1}]])
    assert.throws(()=>lower({...spec,successors}),/successor/);
  assert.throws(()=>lower({...spec,steps:[{...spec.steps[0],state:[]},spec.steps[1]]}),/successor/);
});

test('authority is scoped to the executable and binding, continuation to the actual predecessor',()=>{
  const desc=museDecoder();
  const config={h:2,ff:2,d:2,heads:1,groups:1,k:2,q:2,epsilon:1e-5,postEpsilon:1e-8,
    queryScale:1,theta:0,initial:[null,null],window:2};
  const weights=new Map(desc.program.ports.map(p=>{
    const shape=p.axes.map(()=>2);
    const data=shape.length===1?new Float32Array(2):Float32Array.of(1,0,0,1);
    return [p.role,{shape,format:0,bytes:data.byteLength,address:identity({shape,values:[...data]}),
      read:(offset,n)=>new Uint8Array(data.buffer,offset,n)}];
  }));
  const bound=bindTransition(desc,config,weights);
  const unbound={binding:bound.binding,arithmetic,wasm:kappa(module)};
  const provider=identity({...unbound,rowImplementation,runtime});
  const trusted=new Map(bound.requirements.map(r=>[r.key,identity({test:provider,key:r.key})]));
  const verify=(p,r,address)=>p===provider&&trusted.get(r.key)===address;
  const controller=new AbortController();
  const candidate={module,provider,capacity:wasm.memory.buffer.byteLength,evidence:[...trusted].map(([requirement,receipt])=>({requirement,receipt}))};
  const open=(c,v)=>bound.session(c,v,undefined,controller.signal);
  assert.throws(()=>open(candidate,()=>false),/Unverified/);
  assert.throws(()=>open({...candidate,provider:identity(unbound)},()=>true),/Unverified/);
  assert.throws(()=>open({...candidate,module:module.subarray(1)},verify),/Unverified/);
  assert.throws(()=>open({...candidate,evidence:candidate.evidence.slice(1)},verify),/Unverified/);
  assert.throws(()=>open({...candidate,provider:identity({...unbound,rowImplementation})},()=>true),/Unverified/);
  const step=open(candidate,verify),a=Float32Array.of(1,2),b=Float32Array.of(-2,1);
  const first=step(a),second=step(b,first.successor),repeat=step(b,first.successor);
  assert.deepEqual(second,repeat);
  assert.equal(step.stats().hits,1);
  assert.ok(step.stats().reused>0);
  assert.equal(step.address(second.successor,0,desc.program.plan[0].key),
    step.address(repeat.successor,0,desc.program.plan[0].key));
  assert.notDeepEqual(second.output,step(b).output);
  assert.throws(()=>open(candidate,verify)(b,first.successor),/predecessor/);
  assert.throws(()=>step(b,{...first.successor}),/predecessor/);
  assert.throws(()=>step(Float32Array.of(NaN,1),first.successor),/activation/);
  assert.deepEqual(step(a,second.successor).output,step(a,step(b).successor).output);
  controller.abort();
  assert.throws(()=>step(b,first.successor),/Inactive/);
  assert.throws(()=>open(candidate,verify),/Unverified/);
  assert.equal(step.stats().poolLiveBytes,0);
});

test('sliding attention retires exactly the oldest key and value at the imported window',()=>{
  // Use the actual positional policy with a reduced one-head binding so the
  // boundary is affordable without a checkpoint. Every row has a distinct
  // phase. Reindexing after retirement would change the observed scores.
  const desc=museDecoder();
  const config={...operands.muse.config,h:2,ff:2,d:2,heads:1,groups:1,k:2,q:2};
  const weights=new Map(desc.program.ports.map(p=>{
    const shape=p.axes.map(()=>2);
    const data=shape.length===1?new Float32Array(2):Float32Array.of(1,0,0,1);
    return [p.role,{shape,format:0,bytes:data.byteLength,address:identity({shape,values:[...data]}),
      read:(offset,n)=>new Uint8Array(data.buffer,offset,n)}];
  }));
  const bound=bindTransition(desc,config,weights);
  const keys=[],values=[];
  let q,scores,probs,mix;
  const step=bound.probe(project,(name,row)=>{
    if(name==='k.rotary')keys.push(row);
    if(name==='self_attn.v_proj')values.push(row);
    if(name==='q.rotary')q=row;
    if(name==='logits')scores=row;
    if(name==='probabilities')probs=row;
    if(name==='attention')mix=row;
  });
  const f=Math.fround;
  let prior;
  for(let i=0;i<=config.window;i++){
    prior=step(Float32Array.of(1,i),prior).successor;
    assert.equal(scores.length,Math.min(i+1,config.window));
    if(i+1<config.window)continue;
    const from=i+1-config.window;
    const expected=new Float32Array(config.d);
    for(let j=0;j<config.window;j++){
      const key=keys[from+j],value=values[from+j];
      const dot=f(f(q[0]*key[0])+f(q[1]*key[1]));
      assert.equal(scores[j],f(dot*f(1/Math.sqrt(config.d))));
      for(let k=0;k<config.d;k++)expected[k]+=f(probs[j]*value[k]);
    }
    assert.deepEqual(mix,expected);
  }
});

test('the complete text schedule binds without any payload read',()=>{
  const {logits,greedy}=bindMuseText(headers,()=>assert.fail('eager read'));
  const sealed=model.facets.desiredState.execution.decoderConformance.text;
  for(const [kind,graph] of Object.entries({logits,greedy})){
    assert.deepEqual(sealed[kind],{binding:graph.binding,requirements:identity(graph.requirements)});
  }
  assert.notEqual(logits.binding,greedy.binding);
  assert.ok(greedy.requirements.length>logits.requirements.length);
  const changed=structuredClone(headers);
  changed.config.text_config.layer_types.pop();
  assert.throws(()=>bindMuseText(changed,()=>{}),/Incomplete/);
});

test('two reduced dense layers carry token identity, KV and selection through generation',()=>{
  const literals=[];
  const tensors={};
  function weight(name,shape,data){
    const start=literals.length*2;
    for(const x of data)literals.push(new Uint32Array(Float32Array.of(x).buffer)[0]>>>16);
    tensors[name]={shape,dtype:'BF16',data_offsets:[start,literals.length*2]};
  }
  const prefix='model.language_model.';
  const I=[1,0,0,1];
  weight(prefix+'embed_tokens.weight',[2,2],I);
  const types=['sliding_attention','full_attention'];
  for(const i of types.keys())for(const port of museDecoder().program.ports){
    const name=prefix+'layers.'+i+'.'+port.role;
    if(port.axes.length===1)weight(name,[2],[0,0]);
    else weight(name,[2,2],I);
  }
  weight(prefix+'norm.weight',[2],[0,0]);
  weight('lm_head.weight',[2,2],[0,1,1,0]);
  const raw=new Uint8Array(Uint16Array.from(literals).buffer);
  const t={...headers.config.text_config,vocab_size:2,hidden_size:2,head_dim:2,
    num_attention_heads:1,num_key_value_heads:1,intermediate_size:2,
    num_hidden_layers:types.length,layer_types:types,layer_rope_theta:[500000,0],sliding_window:2};
  const archive={config:{text_config:t},files:[{sha256:kappa(raw),headerBytes:0,size:raw.length,tensors}]};
  let reads=0;
  const graph=bindMuseText(archive,({offset},at,n)=>{
    ++reads;
    return raw.subarray(offset+at,offset+at+n);
  });
  const execute=graph.greedy.probe(contractRows(instantiate(),wasm.memory.buffer.byteLength));
  const run=generate(execute,[0],(_,s)=>s.position===2);
  const [a,b,c]=[...run];
  assert.deepEqual([a.token,b.token,c.token],[1,0,1]);
  assert.equal(reads,Object.keys(tensors).length+1);
  const {products,activations,activationHits}=execute.stats();
  assert.ok(activationHits>0);
  assert.equal(products,activations+activationHits);
  assert.ok(execute.stats().activationBytesAvoided>0);
  const repeat=execute(Uint32Array.of(1),a.successor);
  assert.equal(repeat.successor,b.successor);
  assert.equal(execute.stats().products,products);
  assert.equal(execute.stats().activations,activations);
  const alternate=execute(Uint32Array.of(0),a.successor);
  assert.notEqual(alternate.successor.key,b.successor.key);
  assert.notEqual(execute(Uint32Array.of(1),alternate.successor).successor.key,c.successor.key);
  assert.equal(reads,Object.keys(tensors).length+1);
  assert.throws(()=>execute(Uint32Array.of(2)),/token/);
  assert.throws(()=>[...generate(execute,[-1],()=>true)],/token/);
  execute.close();
  assert.equal(execute.stats().poolLiveBytes,0);
});

test('the same expert remains executable across order changes and retires under pressure',()=>{
  const w=Float32Array.of(1,2,3,4,5,6);
  const seen=[];
  const op={shape:[2,1,3],bytes:w.byteLength,format:0,address:identity([...w]),
    read:(at,n)=>{seen.push(at);return new Uint8Array(w.buffer,at,n);}};
  const row=w.byteLength/op.shape.at(-1);
  const project=contractRows(instantiate(),row*2+scratch(2,1));
  assert.deepEqual([...project(op,Float32Array.of(1,2),[0,1])],[5,11]);
  assert.deepEqual([...project(op,Float32Array.of(2,1),[1,0])],[10,4]);
  assert.deepEqual(seen,[0,row]);
  project.disclose([{operand:op,index:1}]);
  assert.deepEqual([...project(op,Float32Array.of(1,2),[2])],[17]);
  assert.ok(project.stats().poolPeakBytes<=row*2+scratch(2,1));
  project.resize(0);
  assert.equal(project.stats().poolLiveBytes,0);
  project.resize(row+scratch(2,1));
  assert.deepEqual([...project(op,Float32Array.of(1,2),[0])],[5]);
  assert.equal(seen.length,4);
  assert.throws(()=>project({...op,format:8},Float32Array.of(1,2),[0]),/matrix/);
  project.close();
});

test('every requested operand byte is either transported or served by resident storage',()=>{
  const evidence=JSON.parse(readFileSync('prism/decoder-residency.json'));
  assert.equal(evidence.provider,read('src/prism/transition.mjs'));
  assert.equal(evidence.rowImplementation,rowImplementation);
  assert.equal(evidence.module,report.wasm);
  assert.equal(evidence.comparison,read('prism/decoder-comparison.json'));
  for(const name of ['qwen','muse']){
    const {weights,config}=operands[name],{capacity,transport}=evidence[name];
    assert.ok(Number.isSafeInteger(capacity)&&capacity>0);
    assert.equal(transport.length,report[name].steps.length);
    let requests=0,bytes=0;
    const visited=new Set();
    for(const [i,row] of transport.entries()){
      const {routes}=report[name].steps[i];
      for(const w of weights){
        const indexed=w.shape.length===3;
        const count=indexed?config.expert:1;
        const selection=indexed?routes[0][1]:[0];
        for(const ordinal of selection){
          ++requests;
          bytes+=w.bytes/count;
          visited.add(w.address+'/'+ordinal);
        }
      }
      assert.equal(row.reads+row.reused,requests);
      assert.equal(row.bytes+row.avoidedBytes,bytes);
      assert.ok(row.reads>=visited.size);
      assert.ok(row.reused>=0&&row.avoidedBytes>=0);
      if(i===0)assert.equal(row.avoidedBytes,0);
    }
    assert.ok(transport.at(-1).reused>0);
  }
});

test('physical row partition survives repartition, pressure and ordered expert selection',()=>{
  const raw=Float32Array.from({length:24},(_,i)=>i-10);
  const seen=[];
  const matrix={shape:[2,6,2],format:0,address:identity([...raw]),bytes:raw.byteLength,
    read(at,n,target){seen.push([at,n]);target.set(new Uint8Array(raw.buffer,at,n));return target;}};
  const x=Float32Array.of(1,-2,-4,3),ids=[1,0],row=raw.BYTES_PER_ELEMENT*matrix.shape[0];
  const expected=ids.flatMap((id,j)=>Array.from({length:6},(_,i)=>{
    const p=(id*6+i)*2;
    return x[2*j]*raw[p]+x[2*j+1]*raw[p+1];
  }));
  const project=contractRows(instantiate(),raw.byteLength+scratch(2,6));
  assert.deepEqual([...project({...matrix,extent:row*2},x,ids)],expected);
  assert.equal(seen.length,6);
  assert.deepEqual([...project({...matrix,extent:row*3},x,ids)],expected);
  assert.equal(seen.length,6);
  project.disclose([{operand:matrix,index:1}]);
  project.resize(row*6+scratch(2,6));
  assert.deepEqual([...project(matrix,x.subarray(0,2),[1])],expected.slice(0,6));
  // Relative restore prices are measured. Either ordinal may have been
  // cheaper to retire. Counters still partition the full request exactly.
  const delivered=project.stats();
  assert.equal(delivered.bytes+delivered.avoidedBytes,raw.byteLength*2+row*6);
  assert.equal(delivered.bytes,seen.reduce((sum,[,n])=>sum+n,0));
  const before=seen.length;
  project.resize(row*2+scratch(2,1));
  const workspace=project.take(row/Float32Array.BYTES_PER_ELEMENT);
  assert.deepEqual([...project(matrix,x,ids)],expected);
  assert.ok(seen.slice(before).every(([at,n])=>at%row===0&&n===row));
  assert.equal(project.stats().stagedBytes,0);
  project.give(workspace);
  project.resize(row+scratch(2,1)-1);
  assert.throws(()=>project(matrix,x,ids),/encoded row/);
  project.close();
});

test('one physical mapping enforces ownership, live pinning and nonnegative growth',async()=>{
  const {residency}=await import('../src/prism/residency.mjs');
  const pool=residency(6);
  const evicted=[];
  pool.map(1,8,()=>new Uint8Array(9));
  const admit=(label,n)=>{
    const ptr=pool.acquire(n);
    const offer=pool.claim(n,()=>({write:0,restore:0}),()=>{
      pool.vacate(ptr);evicted.push(label);
    },ptr);
    return {ptr,offer};
  };
  const a=admit('a',4);
  pool.unpin(a.offer);
  const b=admit('b',2);
  assert.deepEqual(evicted,[]);
  const c=admit('c',4);
  assert.equal(c.ptr,a.ptr);
  assert.deepEqual(evicted,['a']);
  assert.equal(pool.stats().poolLiveBytes,6);
  pool.unpin(c.offer);
  pool.unpin(b.offer);
  pool.resize(0);
  assert.equal(pool.stats().poolLiveBytes,0);
  const engine=instantiate(),provider=contractRows(engine,engine.memory.buffer.byteLength);
  assert.throws(()=>contractRows(engine,engine.memory.buffer.byteLength),/already bound/);
  const start=engine.__heap_base.value;
  assert.throws(()=>engine.project(start,0,1,1,start),WebAssembly.RuntimeError);
  assert.throws(()=>engine.project(0,0,1,1,start),WebAssembly.RuntimeError);
  assert.throws(()=>engine.project(start,0,1,1,engine.memory.buffer.byteLength),WebAssembly.RuntimeError);
  provider.close();
  contractRows(engine,engine.memory.buffer.byteLength).close();
});

test('consume all surviving outputs before a cold row can displace them',()=>{
  const values=Float32Array.of(1,2,3,4,5);
  const row=values.BYTES_PER_ELEMENT;
  const operand={address:identity([...values]),shape:[1,values.length],bytes:values.byteLength,
    extent:row,format:0,read:(at,n)=>new Uint8Array(values.buffer,at,n)};
  const grant=values.byteLength-row+scratch(1,1);
  const dot=contractRows(instantiate(),grant);
  const first=dot(operand,Float32Array.of(1));
  assert.deepEqual(first,values);
  const before=dot.stats();
  const second=dot(operand,Float32Array.of(-2));
  assert.deepEqual(second,values.map(v=>-2*v));
  const after=dot.stats();
  assert.equal(after.avoidedBytes,values.byteLength-row);
  assert.equal(after.bytes-before.bytes,row);
  assert.equal(after.poolPeakBytes,grant);
  dot.close();
});
