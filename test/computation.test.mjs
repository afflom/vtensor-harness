import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tensorContract,tensorProvider,computationOf,causalState,localDot,localSurface,
  consoleSurface,consoleDot} from '../src/prism/computation.mjs';
import {address} from '../src/prism/admission.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import evidence from '../prism/computation.json' with {type:'json'};
import {request} from '../tools/computation-contract.mjs';

const operands=[Uint8Array.of(252,4,252,4),Uint8Array.of(1,255,128,127)];
const prior=address({state:'test'});
const bytes=operands.reduce((n,v)=>n+v.length,Int32Array.BYTES_PER_ELEMENT);
const quote={bytes,micros:7};
const input=(sequence=causalState(prior),quotes=[quote])=>({operands,sequence,quotes});
function provider(t,overrides={}) {
  const otel=createTelemetry();
  t.after(()=>otel.shutdown());
  return {otel,p:tensorProvider({...tensorContract,surface:localSurface,capacity:()=>bytes,
    execute:localDot,alive:()=>true,otel,...overrides})};
}

test('Console and local guest agree on signed IQ3 coordinates, min Q8 and the complete lifecycle',()=>{
  const {prismModel,validation,wasm,runs}=evidence;
  assert.ok(validation.validatedOriginalInput && validation.structuralComplete && validation.semanticValid);
  assert.deepEqual(validation.contradictions,[]);
  const mod=new WebAssembly.Module(Buffer.from(wasm.wasmBase64,'base64'));
  assert.deepEqual(WebAssembly.Module.imports(mod),[]);
  const {uml_step}=new WebAssembly.Instance(mod).exports;
  const edges=prismModel.facets.uml.transitions;
  let accepted=0;
  for (const [from,s] of Object.entries(wasm.umlStateIndex)) for(const [event,e] of Object.entries(wasm.umlEventIndex)) {
    const edge=edges.find(t=>t.from===from && t.event===event);
    assert.equal(uml_step(s,e),edge?wasm.umlStateIndex[edge.to]:-1);
    if(edge)accepted++;
  }
  assert.equal(accepted,edges.length);
  for(const {executionResult:r} of runs){
    assert.equal(localDot(r.x,r.y),r.kappaEval);
    assert.equal(uml_step(r.state,r.event),r.nextState);
  }
  assert.equal(consoleDot(0x04fc04fc,0x7f80ff01),1012);
  assert.throws(()=>consoleDot(0,0),/No matching/);
  const grid=readFileSync('prism/products/grid.bin');
  const lanes=Int32Array.BYTES_PER_ELEMENT;
  const codes=1<<(Uint8Array.BYTES_PER_ELEMENT*8);
  const words=grid.subarray(0,grid.length-codes/2);
  for(let offset=0;offset<words.length;offset+=lanes)for(let mask=0;mask<1<<lanes;mask++){
    const v=Int8Array.from(words.subarray(offset,offset+lanes),(x,i)=>mask&(1<<i)?-x:x);
    const q=Int8Array.of(-128,-1,0,127);
    for(let i=0;i<lanes;i++){
      const pack=a=>new DataView(a.buffer).getInt32(0,true);
      assert.equal(localDot(pack(v),pack(q)),v.reduce((sum,x,j)=>sum+x*q[j],0));
      q.set([q[1],q[2],q[3],q[0]]);
    }
  }
});

test('a computation can have different physical realizations without cross-provider replay',async t=>{
  const {p:a,otel}=provider(t);
  const {p:b}=provider(t,{surface:consoleSurface,execute:consoleDot});
  const task=input(),r=await a.resolve(task),s=await b.resolve(input());
  assert.equal(task.sequence.head,r.receipt.successor);
  assert.equal(r.value,1012);
  for(const k of ['computation','successor','result'])assert.equal(r.receipt[k],s.receipt[k]);
  for(const k of ['provider','placement','kappa'])assert.notEqual(r.receipt[k],s.receipt[k]);
  const reuse={...quote,micros:1,receipt:r.receipt};
  await assert.rejects(b.resolve(input(undefined,[reuse])),/admissible/);
  await assert.rejects(a.resolve(input(task.sequence,[reuse])),/admissible/);
  await assert.rejects(a.resolve(input(undefined,[{...reuse,receipt:{...r.receipt}}])),/admissible/);
  const v=await a.resolve(input(undefined,[quote,reuse]));
  assert.equal(v.receipt.source,r.receipt.kappa);
  assert.equal(v.receipt.costs.avoided,1);
  assert.equal(v.receipt.costs.executions,0);
  const {kappa:key,...body}=v.receipt;
  assert.equal(address(body),key);
  assert.equal(v.receipt.computation,computationOf(operands,prior).key);
  assert.notEqual(v.receipt.computation,computationOf([...operands].reverse(),prior).key);
  const {spans}=await otel.snapshot();
  const span=spans.find(s=>s.attributes['prism.receipt.kappa']===key);
  assert.equal(span.attributes['prism.compute.avoided'],1);
  assert.equal(span.attributes['prism.source.kappa'],r.receipt.kappa);
  assert.deepEqual(span.events.map(e=>e.name),['prism.bind','prism.plan','prism.admit','prism.witness','prism.verify','prism.settle']);
});

test('a more expensive return never overrides an eligible cheaper computation, and retirement invalidates reuse',async t=>{
  const retired=new Set(),{p}=provider(t,{alive:place=>!retired.has(place)});
  const {receipt}=await p.resolve(input());
  const reuse={...quote,receipt,micros:quote.micros+1};
  assert.equal((await p.resolve(input(undefined,[reuse,quote]))).receipt.source,null);
  retired.add(receipt.placement);
  await assert.rejects(p.resolve(input(undefined,[reuse])),/admissible/);
});

test('unavailable capabilities, unmeasured costs, overdraw, mismatch and cancellation never advance the head',async t=>{
  assert.throws(()=>provider(t,{operation:'qwen.generate'}),/Unsupported/);
  assert.throws(()=>provider(t,{execute:()=>0}),/provenance/);
  const {p,otel}=provider(t,{surface:address({device:'test'}),execute:()=>0});
  const task=input();
  for(const quotes of [[],[{bytes,micros:null}],[{bytes:bytes+1,micros:0}]])
    await assert.rejects(p.resolve({...task,quotes}),/admissible/);
  await assert.rejects(p.resolve(task),/witness/);
  await assert.rejects(p.resolve({...task,signal:AbortSignal.abort()}),/abort/i);
  assert.equal(task.sequence.head,prior);
  const {spans}=await otel.snapshot();
  for(const span of spans)assert.equal(span.events.at(-1).name,'prism.discard');
});

test('a stale predecessor loses even if its independently checked result is correct',async t=>{
  const deferred=Promise.withResolvers();
  const {p}=provider(t,{surface:address({device:'delayed'}),execute:()=>deferred.promise});
  const {p:other}=provider(t);
  const task=input();
  const old=p.resolve(task);
  await assert.rejects(p.resolve(task),/already running/);
  const current=await other.resolve(task);
  deferred.resolve(current.value);
  await assert.rejects(old,/Stale/);
  assert.equal(task.sequence.head,current.receipt.successor);
});
test('the Console dependency checkpoint covers the numerical comparison and both receipt chains',()=>{
  const read=name=>JSON.parse(readFileSync('prism/computation-'+name+'.json'));
  const {checkpoint,verification}=read('flow');
  assert.equal(verification.verified,true);
  assert.deepEqual(verification.contradictions,[]);
  assert.equal(checkpoint.credits,request.initialCredits);
  assert.deepEqual(checkpoint.steps.map(({id,payloadKappa,requires})=>({id,payloadKappa,requires})),request.steps);
  const sharing=JSON.parse(readFileSync('prism/stream-sharing.json'));
  assert.equal(sharing.modelKappa,request.steps.find(step=>step.id==='application').payloadKappa);
  assert.deepEqual([sharing.sequences,sharing.queued,sharing.answer.trim()],[1,0,String(31-13)]);
  assert.ok(sharing.input>0&&sharing.generated>0);
  assert.ok(0<=sharing.observedMs&&sharing.observedMs<=sharing.visibleMs&&sharing.visibleMs<=sharing.totalMs);
  const {control,candidate}=JSON.parse(readFileSync('prism/tool-sharing.json'));
  assert.equal(candidate.modelKappa,sharing.modelKappa);
  assert.notEqual(control.modelKappa,candidate.modelKappa);
  assert.equal(candidate.weights,control.weights);
  assert.deepEqual(candidate.overlap,{sequences:1,queued:0});
  assert.equal(control.overlap.sequences+control.overlap.queued,2);
  const [first]=control.observations;
  for(const run of [control,candidate]){
    assert.equal(run.replay,false);
    assert.equal(run.crossedCallStatus,400);
    assert.equal(run.independentCalls,true);
    assert.equal(run.observations.length,3);
    for(const item of run.observations.slice(0,2)){
      assert.deepEqual(item.items,['function_call']);
      assert.equal(item.cached,0);
      assert.equal(item.generated,first.generated);
      assert.equal(item.fresh,first.fresh);
      assert.ok(item.firstArgumentMs>0&&item.firstArgumentMs<=item.elapsedMs);
    }
    const reply=run.observations.at(-1);
    assert.equal(reply.answer.trim(),String(Buffer.byteLength('café')));
    assert.ok(reply.firstVisibleMs>0&&reply.firstVisibleMs<=reply.elapsedMs);
    assert.ok(run.roundTripMs>=run.proposalsMs&&run.proposalsMs>0);
  }
  const fold=read('fold');
  assert.equal(fold.modelKappa,tensorContract.modelKappa);
  assert.ok(fold.contributions>fold.blocks && fold.blocks===fold.orderedPrefixChecks);
  const {records,observations}=read('receipts');
  assert.equal(new Set(records.map(r=>r.provider)).size,2);
  assert.equal(new Set(records.map(r=>r.successor)).size,1);
  assert.equal(records.length,observations.length);
  for(const [i,{kappa,...body}] of records.entries()){
    assert.equal(address(body),kappa);
    const {computation,placement,provider,representation,grant,source,prior,operation,semantics,operands,costs}=body;
    assert.equal(computation,address({operation,operands,prior,semantics}));
    assert.equal(placement,address({computation,provider,representation,grant,source,bytes:costs.reservedBytes}));
    assert.equal(observations[i].attributes['prism.receipt.kappa'],kappa);
    assert.equal(observations[i].attributes['prism.compute.avoided'],costs.avoided);
    if(source) {
      const parent=records.find(r=>r.kappa===source);
      assert.equal(parent.provider,provider);
      assert.equal(parent.computation,computation);
      assert.equal(costs.executions,0);
    }
  }
});
