// Fresh process per strategy. Only public input IDs and vocabulary pieces
// enter generation. Native outcomes are opened after the iterator closes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {encodedArithmetic,executionFamily,observations} from '../src/prism/transition.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {bindQwenModel,openPrediction} from '../src/prism/prediction.mjs';
import {verifiedGreedy} from '../src/prism/verification.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {openTrunk} from './import-trunk.mjs';
import {serialSchedule} from '../src/prism/frontier.mjs';
import {directory} from './checkpoint-directory.mjs';
import {timeline} from '../src/prism/schedule.mjs';
import control from '../prism/planes-trunk.json' with {type:'json'};

const [build,dir,lexicon,domain,mode,phase,storage]=process.argv.slice(2);
if(phase)assert.ok(['save','resume'].includes(phase)&&mode==='verified'&&storage);
assert.ok(['direct','verified','eager'].includes(mode));
assert.ok(['residual','stream'].includes(domain));
const proof=JSON.parse(readFileSync('prism/prediction-'+domain+'.json'));
const read=file=>readFileSync(join(dir,file));
const ids=name=>read(name+'.txt').toString().trim().split(/\s+/).filter(Boolean).map(Number);
const bytes=x=>Buffer.from(x.buffer,x.byteOffset,x.byteLength);
const vocab=readFileSync(lexicon),pieces=[];
for(let at=0;at<vocab.length;){
  const size=vocab.readUInt32LE(at),stop=vocab[at+4];
  at+=5;
  assert.ok(stop<=1&&at+size<=vocab.length);
  pieces.push({stop,text:vocab.subarray(at,at+size)});
  at+=size;
}
const inputs=ids('inputs'),prompt=read('prompt.txt');
assert.ok(Buffer.concat(inputs.map(id=>pieces[id].text)).equals(prompt));
const module=readFileSync('dist/compiled-graph.wasm'),activation=readFileSync('dist/planes.wasm');
assert.equal(identity(await decoderRuntime('.')),runtime);
assert.equal(runtime,proof.runtime);
assert.equal(kappa(module),control.wasm);
assert.equal(kappa(activation),control.activation);
const files=await openTrunk(build,process.availableMemory());
try{
  const model=bindQwenModel(files.spec,files.read,encodedArithmetic,nonlinearLaws,proof.axes);
  assert.equal(model.binding,proof.binding);
  const [head]=model.heads;
  const full=executionFamily([model.hidden,model.readout,...head.graphs]);
  assert.equal(full.subject,proof.subject);
  assert.equal(head.binding,proof.head);
  const provider=full.describe(module,activation);
  assert.equal(provider,proof.provider);
  const requirements=[...full.requirements,...head.columns.requirements];
  assert.equal(identity(requirements),proof.requirements);
  const receipt=identity(proof);
  const grants=new Set(requirements.map(r=>r.key));
  const evidence=requirements.map(r=>({requirement:r.key,receipt}));
  const verify=(p,r,id)=>p===provider&&grants.has(r.key)&&id===receipt;
  const active=mode!=='direct';
  const workspace=active?head.columns.bytes:0;
  const grant=process.availableMemory();
  const host=full.compare({capacity:grant-workspace,module,activation,provider,evidence},verify,files.signal);
  const scores=[],proposals=[],events=[],steps=[],output=[];
  const score=list=>observations(['output'],(_,x)=>list.push(bytes(x)));
  const target=host.start(model.hidden),readout=host.start(model.readout,score(scores));
  let draft,decoder;
  if(active){
    assert.equal(head.columns.eligible([{provider,evidence}],verify).length,1);
    draft=openPrediction(head,{start(graph,observe,signal){
      const run=host.start(graph,graph===head.graphs.at(-1)?score(proposals):observe,signal);
      if(graph===head.decoder.stage)decoder=run;
      return run;
    }},workspace,files.signal);
    if(mode==='eager'){
      const {advance,release}=draft;
      draft={...draft,prepare(pairs){
        let prior;
        for(const {id,residual} of pairs){
          const next=advance(id,residual,prior?.successor);
          if(prior)release(prior.successor);
          prior=next;
        }
        proposals.splice(0,proposals.length-1);
        return {successor:prior.successor,predict:()=>prior.prediction};
      }};
    }
  }
  const binding=model.target.greedy.binding;
  const saved=phase==='resume'?JSON.parse(readFileSync(0)):undefined;
  const scope=identity({model:model.binding,inputs,receipt});
  const checkpoint=saved?.checkpoint;
  let restore,snapshot;
  const lease=phase&&directory(storage,{capacity:grant-workspace,scope,signal:files.signal,
    authorize:({subject,action,scope:s,binding:b})=>{
      if(s!==scope)return false;
      if(action==='checkpoint')return !saved&&b===binding&&subject===steps.at(-1).key;
      if(action==='continue')return b===binding&&subject===checkpoint?.root;
      if(action==='retain')return !saved&&(b===model.hidden.binding||b===head.binding);
      return saved&&['restore','consume'].includes(action)&&(
        b===model.hidden.binding&&subject===checkpoint.pin.target.address||
        b===head.binding&&subject===checkpoint.pin.forecast.address);
    }});
  const resume=saved&&{...checkpoint,lease,restored(costs){
    restore={bytes:costs.reduce((n,c)=>n+c.readBytes,0),products:host.stats().rows.products,
      weightBytes:files.stats().transportBytes-before.transportBytes,
      micros:Math.ceil((performance.now()-start)*1000)};
    assert.equal(restore.products,0);
    assert.equal(restore.weightBytes,0);
    assert.ok(restore.bytes>0);
  }};
  const stream=verifiedGreedy({target,readout,draft,binding,check:files.check,resume},resume?undefined:inputs);
  const before=files.stats(),start=performance.now();
  let time=start,traffic=before.transportBytes,products=0,peak=0;
  try{
    for(const step of stream){
      const now=performance.now(),rows=host.stats().rows,stats=files.stats();
      const piece=pieces[step.token];
      if(!piece.stop)output.push(piece.text);
      events.push({id:String(step.position),kind:events.length?'token':resume?'restore and advance':'prompt',
        micros:Math.ceil((now-time)*1000),transportBytes:stats.transportBytes-traffic,
        products:rows.products-products});
      assert.ok(rows.poolLiveBytes<=rows.poolCapacityBytes);
      peak=Math.max(peak,rows.poolPeakBytes+grant-rows.poolCapacityBytes);
      time=now;
      products=rows.products;
      traffic=stats.transportBytes;
      steps.push(step);
      console.error(mode,step.position,step.token,step.proposal,events.at(-1).products);
      if(piece.stop||piece.text.includes(10))break;
      if(phase==='save'&&step.accepted===false){
        const result=stream.next(lease);
        assert.ok(result.done);
        snapshot=result.value;
        break;
      }
    }
  }finally{stream.return();}
  const prefix=decoder?.stats().prefixPositions??0;
  const skipped=decoder?.stats().undemanded??0;
  const targetPrefix=target.stats().prefixPositions;
  draft?.close();
  target.close();
  readout.close();
  host.close();
  assert.equal(host.stats().rows.poolLiveBytes,0);
  assert.equal(host.stats().ops.stateBytes,0);
  assert.equal(host.stats().clients,0);
  const text=Buffer.concat(output);
  const skip=saved?.trajectory.length??0;
  const expected=ids('tokens');
  const end=phase==='save'?steps.length:expected.length;
  if(phase==='save')assert.ok(snapshot);
  const all=Buffer.concat(expected.slice(skip,end).filter(t=>!pieces[t].stop).map(t=>pieces[t].text));
  assert.ok(text.equals(all));
  if(phase!=='save')assert.equal((saved?.completion??'')+text.toString(),read('completion.txt').toString());
  assert.deepEqual(steps.map(s=>s.token),expected.slice(skip,end));
  assert.equal(scores.length,steps.length);
  assert.equal(proposals.length,active?steps.length-(skip?0:1):0);
  if(active)assert.deepEqual(steps.slice(skip?0:1).map(s=>s.proposal),ids('proposals').slice(Math.max(0,skip-1),end-1));
  const match=(data,name)=>{
    assert.ok(data.equals(read(name)),name+' differs from native');
    return kappa(data);
  };
  const trajectory=steps.map((step,i)=>({...step,
    scores:match(scores[i],step.position+'.target'),
    ...(active&&(skip||i)?{draft:match(proposals[skip?i:i-1],(step.position-1)+'.draft')}:{})}));
  const schedule=serialSchedule(events,peak);
  const costs=timeline({steps:[]},schedule);
  assert.ok(costs.peakBytes<=grant);
  const source=kappa(readFileSync('tools/verification-reference.cpp'));
  const demand=identity({inputs,vocabulary:kappa(vocab),completion:'through first newline or end of generation'});
  console.log(JSON.stringify({source,domain,mode,receipt,provider,model:model.binding,binding:model.target.greedy.binding,
    demand,inputs,prompt:prompt.toString(),completion:text.toString(),trajectory,prefix,skipped,targetPrefix,
    products,events,schedule,grant,costs,restore,checkpoint:snapshot},null,2));
}finally{files.close();}
