// Public raw dialogue. Each observation starts in a new process. Neither
// the measurement records nor the root directory grants a restore right.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,openSync,closeSync,mkdtempSync,rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {trace} from '@opentelemetry/api';
import {createTelemetry} from '../src/telemetry.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {returnedObservations,encodedArithmetic} from '../src/prism/transition.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {inference} from '../src/prism/inference.mjs';
import {frontierRecord,serialSchedule} from '../src/prism/frontier.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {openTrunk} from './import-trunk.mjs';
import {directory} from './checkpoint-directory.mjs';
import proof from '../prism/planes-trunk.json' with {type:'json'};
import profile from '../prism/coverage-profile.json' with {type:'json'};
import control from '../prism/prompt-demand.json' with {type:'json'};

const [build,prefix,full,root]=process.argv.slice(2);
const read=(dir,file)=>readFileSync(join(dir,file));
const ids=dir=>read(dir,'inputs.txt').toString().trim().split(/\s+/).map(Number);
if(!root){
  const head=ids(prefix),all=ids(full),tail=all.slice(head.length);
  assert.ok(head.length&&tail.length&&all.every(i=>i===i>>>0));
  assert.deepEqual(all.slice(0,head.length),head);
  const scope=identity({purpose:'public frontier comparison',head});
  const demand=identity({scope,tail,follow:'greedy successor'});
  const path=mkdtempSync(join(tmpdir(),'prism-frontier-'));
  try{
    function run(name,request){
      const input=join(path,name+'.request');
      writeFileSync(input,JSON.stringify({name,scope,demand,tail,...request}),{mode:0o600,flag:'wx'});
      const fd=openSync(input,'r');
      try{
        execFileSync(process.execPath,[fileURLToPath(import.meta.url),build,prefix,full,path],
          {stdio:[fd,'ignore','inherit']});
        return JSON.parse(read(path,name));
      }finally{closeSync(fd);rmSync(input);}
    }
    const replay=run('replay',{});
    const {pin}=replay;
    const restored=run('restored',{pin});
    const measurements=[replay.measurement,restored.measurement];
    const trusted=measurements.map(identity);
    const selected=run('selected',{pin,measurements,trusted});
    const project=x=>x.events.map(({key,position,token})=>({key,position,token}));
    for(const r of [restored,selected]){
      assert.deepEqual(project(r),project(replay));
      assert.equal(r.context,replay.context);
      assert.deepEqual(r.pin,pin);
    }
    assert.ok(measurements.some(m=>identity(m)===selected.receipt));
    console.log(JSON.stringify({dialogue:read(full,'question.txt').toString(),head,tail,scope,demand,
      reference:control.reference,runtime:control.runtime,proof:identity(proof),replay,restored,selected},null,2));
  }finally{rmSync(path,{recursive:true,force:true});}
}else{
  const task=JSON.parse(readFileSync(0));
  const {scope,demand,tail,measurements}=task;
  assert.equal(identity(await decoderRuntime('.')),control.runtime);
  assert.equal(kappa(readFileSync('tools/prompt-reference.cpp')),control.reference);
  const module=readFileSync('dist/compiled-graph.wasm'),activation=readFileSync('dist/planes.wasm');
  assert.equal(kappa(module),proof.wasm);
  assert.equal(kappa(activation),proof.activation);
  const sdk=createTelemetry(),begin=performance.now();
  const files=await openTrunk(build,process.availableMemory());
  try{
    const graph=bindQwenText(files.spec,files.read,encodedArithmetic,nonlinearLaws).greedy;
    assert.equal(graph.binding,proof.binding);
    assert.equal(identity(graph.requirements),profile.requirements);
    const family=inference([graph],[files]),capacity=process.availableMemory();
    const provider=family.describe(module,activation);
    const host=family.calibrate({module,activation,capacity},request=>{
      assert.equal(request.scope,'comparison');
      assert.equal(request.binding,graph.binding);
      assert.equal(request.provider,provider);
      assert.equal(request.requirements,profile.requirements);
      return {...request,signal:files.signal,receipt:identity(proof)};
    },files.signal);
    let scores,pin=task.pin,consumed=0;
    const watch=returnedObservations(['output'],(_,x)=>{assert.equal(scores,undefined);scores=x;});
    const cursor=host.start(graph,watch,files.signal),context=cursor.pricing;
    const opening={micros:Math.ceil((performance.now()-begin)*1000),bytes:files.stats().transportBytes};
    const events=[];
    const store=directory(root,{scope,capacity,signal:files.signal,
      authorize:r=>!r.verified&&r.binding===graph.binding&&r.scope===scope&&(task.pin?
        r.subject===pin.address&&(r.action==='restore'||r.action==='consume'):
        r.action==='retain'&&r.subject===events[0]?.key)});
    const restore={kind:'restore',store,address:pin?.address};
    const prefill={kind:'prefill',inputs:{*[Symbol.iterator](){
      const head=ids(prefix);
      assert.equal(identity({purpose:'public frontier comparison',head}),scope);
      for(const id of head){consumed++;yield Uint32Array.of(id);}
    }}};
    function observe(id,action,reference){
      const op=sdk.begin('prism.frontier.'+id);
      try{
        scores=undefined;
        const prior=cursor.stats(),start=files.stats(),t=performance.now();
        const result=action();
        const micros=Math.ceil((performance.now()-t)*1000);
        const {key,position}=result.successor,token=result.output[0];
        const end=files.stats(),after=cursor.stats();
        const checkpoint=end.transportBytes-start.transportBytes,state=result.costs?.readBytes??0;
        const products=after.products-prior.products,reads=after.reads-prior.reads;
        const event={id,kind:id==='prefix'?(consumed?'prefill':'restore'):id,
          micros,transportBytes:checkpoint+state,checkpoint,state,products,reads,key,position,token};
        if(event.kind==='restore'){
          assert.equal(scores,undefined);
          assert.equal(products+checkpoint+reads+consumed,0);
          assert.equal(result.equivalent,pin.equivalent);
          assert.ok(state>0);
        }else{
          const bytes=Buffer.from(scores.buffer,scores.byteOffset,scores.byteLength);
          assert.ok(bytes.equals(read(...reference)),id+' differs from native');
          assert.equal(token,scores.reduce((i,x,j)=>x>scores[i]?j:i,0));
          Object.assign(event,{words:scores.length,scores:kappa(bytes)});
        }
        assert.ok(after.poolLiveBytes<=after.poolCapacityBytes);
        events.push(event);
        const span=trace.getSpan(op.context);
        span.setAttributes(Object.fromEntries(Object.entries(event).map(([k,v])=>['prism.frontier.'+k,v])));
        if(result.receipt)span.setAttributes({'prism.frontier.receipt':result.receipt,
          'prism.frontier.estimate':result.schedule.micros});
        op.end();
        console.error(task.name,id,micros,products,event.transportBytes);
        return result;
      }catch(e){op.end('error');throw e;}
    }
    let writing;
    const first=observe('prefix',()=>{
      if(!measurements)return pin?cursor.restore(pin.address,store):cursor.prefill(prefill.inputs);
      const trust=new Set(task.trusted);
      return cursor.recover({key:pin.key,demand},measurements.map(measurement=>({
        ...(measurement.origin.kind==='restore'?restore:prefill),measurement
      })),receipt=>trust.has(receipt));
    },[prefix,'prompt.logits']);
    if(!pin){
      const {address,equivalent,costs}=cursor.retain(store);
      pin={address,equivalent,key:first.successor.key};
      writing=costs;
    }
    assert.equal(first.successor.key,pin.key);
    const next=observe('suffix',()=>cursor.prefill(tail.map(i=>Uint32Array.of(i))),[full,'prompt.logits']);
    observe('continuation',()=>cursor.advance(next.output),[full,'continuation.logits']);
    const {poolPeakBytes,poolCapacityBytes}=cursor.stats();
    const schedule=serialSchedule(events,poolPeakBytes);
    const measurement=frontierRecord(context,{key:pin.key,demand},consumed?prefill:restore,schedule);
    cursor.close();
    assert.equal(host.stats().clients,0);
    files.close();
    const released=host.stats().rows.poolLiveBytes+host.stats().ops.stateBytes;
    assert.equal(released,0);
    const {spans}=await sdk.snapshot();
    const attributes=spans.filter(s=>s.name.startsWith('prism.frontier.')).map(s=>s.attributes);
    assert.equal(attributes.length,events.length);
    writeFileSync(join(root,task.name),JSON.stringify({pin,context,provider,opening,consumed,writing,
      reading:first.costs,receipt:first.receipt,estimate:first.schedule,measurement,poolCapacityBytes,
      events,attributes,released}),{flag:'wx',mode:0o600});
  }finally{files.close();await sdk.shutdown();}
}
