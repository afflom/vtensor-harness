// A public comparison root is granted by the supervisor. Production
// manifests and actual chat slots are deliberately outside this fixture.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {trace} from '@opentelemetry/api';
import {createTelemetry} from '../src/telemetry.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {readouts} from '../src/prism/readouts.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {encodedArithmetic} from '../src/prism/transition.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {frontierRecord,serialSchedule} from '../src/prism/frontier.mjs';
import {openTrunk} from './import-trunk.mjs';
import {decoderRuntime} from './decoder-runtime.mjs';
import {directory} from './checkpoint-directory.mjs';
import decisions from '../prism/decisions.json' with {type:'json'};
import proof from '../prism/planes-trunk.json' with {type:'json'};
import proposal from '../prism/prediction-residual.json' with {type:'json'};

const [build,storage,dir,vocab,work,phase]=process.argv.slice(2);
assert.ok(['evaluate','restore','resolve'].includes(phase));
const read=name=>readFileSync(join(dir,name));
const ids=name=>read(name+'.txt').toString().trim().split(/\s+/).map(Number);
const {save}=decisions,{pin,root}=save.checkpoint;
assert.equal(identity(pin),root);
const prefix=[...save.inputs,...save.trajectory.slice(0,-1).map(s=>s.token)];
const all=ids('inputs'),tail=all.slice(prefix.length);
assert.equal(prefix.length,pin.target.position+1);
assert.deepEqual(all.slice(0,prefix.length),prefix);
assert.equal(tail[0],pin.token);
assert.equal(identity(await decoderRuntime('.')),proposal.runtime);
assert.equal(kappa(readFileSync('tools/verification-reference.cpp')),save.source);
const module=readFileSync('dist/compiled-graph.wasm'),activation=readFileSync('dist/planes.wasm');
assert.equal(kappa(module),proof.wasm);
assert.equal(kappa(activation),proof.activation);
const lexicon=readFileSync(vocab),pieces=[];
for(let offset=0;offset<lexicon.length;){
  const n=lexicon.readUInt32LE(offset),stop=lexicon[offset+4];
  offset+=5;
  assert.ok(stop<=1&&offset+n<=lexicon.length);
  pieces.push({stop,text:lexicon.subarray(offset,offset+n)});
  offset+=n;
}
assert.equal(save.demand,identity({inputs:save.inputs,vocabulary:kappa(lexicon),
  completion:'through first newline or end of generation'}));
assert.ok(Buffer.concat(all.map(id=>pieces[id].text)).equals(read('prompt.txt')));
const sdk=createTelemetry(),opening=performance.now();
const files=await openTrunk(build,process.availableMemory());
try{
  const sequence=bindQwenText(files.spec,files.read,encodedArithmetic,nonlinearLaws);
  assert.equal(sequence.greedy.binding,proof.binding);
  assert.equal(sequence.greedy.binding,pin.binding);
  const {hidden,scores,selection,boundary}=sequence.partition;
  const family=readouts(sequence,[files]);
  const capacity=process.availableMemory(),provider=family.describe(module,activation);
  assert.equal(provider,save.provider);
  const expected=new Map(family.coverage.demands.map(d=>[d.binding,d.requirements]));
  const host=family.calibrate({module,activation,capacity},request=>{
    assert.equal(request.scope,'comparison');
    assert.equal(request.provider,provider);
    assert.equal(request.requirements,expected.get(request.binding));
    return {...request,receipt:identity({proof:identity(proof),root,relation:family.relation}),signal:files.signal};
  },files.signal);
  const cursor=host.start(files.signal);
  const setup={micros:Math.ceil((performance.now()-opening)*1000),transportBytes:files.stats().transportBytes};
  const events=[];
  function event(id,action){
    const op=sdk.begin('prism.readout.'+id);
    const before=cursor.stats(),old=files.stats(),start=performance.now();
    try{
      const result=action();
      const micros=Math.ceil((performance.now()-start)*1000);
      const rows=cursor.stats(),products=rows.products-before.products,reads=rows.reads-before.reads;
      const weights=files.stats().transportBytes-old.transportBytes;
      const state=result?.costs?.readBytes??0,written=result?.costs?.writtenBytes??0;
      const row={id,kind:id,micros,products,reads,weights,state,written,
        transportBytes:weights+state+written,liveBytes:rows.poolLiveBytes,peakBytes:rows.poolPeakBytes};
      assert.ok(row.peakBytes<=rows.poolCapacityBytes);
      events.push(row);
      trace.getSpan(op.context).setAttributes(Object.fromEntries(
        Object.entries(row).map(([k,v])=>['prism.readout.'+k,v])));
      op.end();
      console.error(phase,id,micros,products,weights,state,written);
      return result;
    }catch(e){op.end('error');throw e;}
  }
  const base=directory(storage,{capacity,signal:files.signal,scope:pin.scope,
    authorize:r=>!r.verified&&r.binding===hidden.binding&&r.scope===pin.scope&&
      r.subject===pin.target.address&&['restore','consume'].includes(r.action)});
  const start=event('history',()=>cursor.restore(pin.target,base));
  assert.equal(start.key,pin.target.key);
  assert.equal(events[0].weights+events[0].products,0);
  const load=name=>JSON.parse(readFileSync(join(work,name+'.json')));
  const previous=phase==='evaluate'?null:load('evaluate');
  const scope=identity({fixture:root,task:'readout'});
  const store=directory(work,{capacity,signal:files.signal,scope,authorize:r=>!r.verified&&
    r.binding===scores.binding&&r.scope===scope&&(previous?
      r.subject===previous.score.address&&['restore','consume'].includes(r.action):r.action==='retain')});
  const {context,scope:addressSpace}=cursor.pricing(store);
  const demand=identity({scores:scores.binding,selection:selection.binding,position:start.position,history:start.key});
  let scoresAtRoot,score,receipt,estimate;
  if(previous){
    score=previous.score;
    let pricing;
    if(phase==='resolve'){
      const measurements=[previous.measurement,load('restore').measurement];
      const trusted=new Set(measurements.map(identity));
      pricing={measurements,demand,trust:e=>trusted.has(e)};
    }
    const result=event('scores',()=>{
      const restored=cursor.restoreScores(score,store,pricing);
      scoresAtRoot=cursor.scores();
      return restored;
    });
    receipt=result.receipt;
    estimate=result.schedule;
  }else scoresAtRoot=event('scores',()=>cursor.scores());
  const digest=x=>kappa(new Uint8Array(x.buffer,x.byteOffset,x.byteLength));
  assert.equal(digest(scoresAtRoot),save.trajectory.at(-1).scores);
  const first=event('selection',()=>cursor.token());
  assert.equal(first.token,pin.token);
  const again=event('live',()=>cursor.token());
  assert.equal(first,again);
  assert.equal(events.at(-1).products+events.at(-1).transportBytes,0);
  if(!previous)score=event('retain',()=>cursor.retainScores(store)).pin;
  const quote=events[1].state?{kind:'restore',store:{scope:addressSpace},address:score.address}:{kind:'prefill'};
  const measurement=frontierRecord(context,{key:score.key,demand},quote,
    serialSchedule(events.slice(1,3),events[2].peakBytes));
  const trajectory=[],text=[];
  if(phase==='resolve'){
    let edge=event('suffix',()=>cursor.prefill(tail.map(id=>Uint32Array.of(id))));
    for(;;){
      const step=event('decision.'+edge.position,()=>cursor.token());
      const output=cursor.scores();
      const data=Buffer.from(output.buffer,output.byteOffset,output.byteLength);
      assert.ok(data.equals(read(step.position+'.target')));
      trajectory.push({...step,hidden:edge.key,scores:digest(output),words:output.length});
      const piece=pieces[step.token];
      if(!piece.stop)text.push(piece.text);
      if(piece.stop||piece.text.includes(10))break;
      edge=event('advance.'+step.position,()=>cursor.advance(Uint32Array.of(step.token)));
    }
    assert.deepEqual(trajectory.map(s=>s.token),ids('tokens'));
    assert.ok(Buffer.concat(text).equals(read('completion.txt')));
  }
  cursor.close();
  assert.equal(host.stats().clients,0);
  host.close();
  const released=host.stats().rows.poolLiveBytes+host.stats().ops.stateBytes;
  assert.equal(released,0);
  const {spans}=await sdk.snapshot();
  const telemetry=spans.filter(s=>s.name.startsWith('prism.readout.')).map(s=>s.attributes);
  assert.equal(telemetry.length,events.length);
  const observation={phase,provider,relation:family.relation,boundary,bindings:family.coverage.demands,
    reference:save.source,history:pin.target.key,setup,first,score,measurement,receipt,estimate,events,
    prompt:read('prompt.txt').toString(),prefix,tail,trajectory,completion:Buffer.concat(text).toString(),
    released,telemetry};
  writeFileSync(join(work,phase+'.json'),JSON.stringify(observation,null,2)+'\n',{mode:0o600,flag:'wx'});
}finally{files.close();await sdk.shutdown();}
