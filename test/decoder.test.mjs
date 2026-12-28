import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lower} from '../src/prism/transform.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {museDecoder,qwenRecurrentDecoder,arithmetic} from '../src/prism/decoders.mjs';
import {bindTransition,contractRows} from '../src/prism/transition.mjs';
import operands from '../prism/decoder-operands.json' with {type:'json'};
import report from '../prism/decoder-comparison.json' with {type:'json'};
import muse from '../prism/muse/architecture.json' with {type:'json'};
import headers from '../prism/muse/headers.json' with {type:'json'};
import qwen from '../prism/qwen.json' with {type:'json'};

const module=readFileSync('dist/decoder.wasm');
const wasm=new WebAssembly.Instance(new WebAssembly.Module(module)).exports;
const project=contractRows(wasm);
const read=path=>kappa(readFileSync(path));

test('the two independent checkpoints use a shared numerical definition and explicit state outputs',()=>{
  assert.equal(report.wasm,kappa(module));
  assert.equal(report.reference,identity([read('tools/decoder-reference.cpp')]));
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
      const outputs=program.successors.map(({input,step})=>
        row.activations[graph.labels[step]]?[input,row.activations[graph.labels[step]].kappa]:
        [input,row.activations['state.key'].kappa,row.activations['state.value'].kappa]);
      assert.equal(row.output,row.activations[graph.labels.at(-1)].kappa);
      assert.equal(row.successor,identity({binding:bound.binding,position,predecessor:previous,
        activation:row.input,outputs,result:row.output}));
      previous=row.successor;
    }
  }
  assert.equal(operations.size,1);
});

test('one WASM operation handles dense, selected, broadcast and independent activations',()=>{
  const w=Float32Array.of(1,2,3,4,5,6,7,8);
  const operand={shape:[2,2,2],format:0,bytes:w.byteLength,read:(at,n)=>new Uint8Array(w.buffer,at,n)};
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
  const provider=identity({binding:bound.binding,arithmetic,wasm:kappa(module)});
  const trusted=new Map(bound.requirements.map(r=>[r.key,identity({test:provider,key:r.key})]));
  const verify=(p,r,address)=>p===provider&&trusted.get(r.key)===address;
  const candidate={module,provider,evidence:[...trusted].map(([requirement,receipt])=>({requirement,receipt}))};
  assert.throws(()=>bound.session(candidate,()=>false),/Unverified/);
  assert.throws(()=>bound.session({...candidate,module:module.subarray(1)},verify),/Unverified/);
  assert.throws(()=>bound.session({...candidate,evidence:candidate.evidence.slice(1)},verify),/Unverified/);
  const step=bound.session(candidate,verify),a=Float32Array.of(1,2),b=Float32Array.of(-2,1);
  const first=step(a),second=step(b,first.successor),repeat=step(b,first.successor);
  assert.deepEqual(second,repeat);
  assert.notDeepEqual(second.output,step(b).output);
  assert.throws(()=>bound.session(candidate,verify)(b,first.successor),/predecessor/);
  assert.throws(()=>step(b,{...first.successor}),/predecessor/);
  assert.throws(()=>step(Float32Array.of(NaN,1),first.successor),/activation/);
  assert.deepEqual(step(a,second.successor).output,step(a,step(b).successor).output);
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
