import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {museDecoder,museTextInput,museReadout} from '../src/prism/decoders.mjs';
import {bindSequence} from '../src/prism/architecture.mjs';
import {readouts} from '../src/prism/readouts.mjs';
import {serialSchedule} from '../src/prism/frontier.mjs';
import {timeline} from '../src/prism/schedule.mjs';
import {importMuse} from '../tools/import-muse.mjs';
import headers from '../prism/muse/headers.json' with {type:'json'};
import prior from '../prism/decisions.json' with {type:'json'};
import observations from '../prism/readouts.json' with {type:'json'};

function archive(multiplier=1,repeat=false){
  const seq=[],values=new Map();
  function add(name,shape,x){
    const bytes=new Uint8Array(new Float32Array(x).buffer);
    const source=identity(x);
    const address=identity({sha256:source,offset:0,bytes:bytes.length});
    seq.push({name,shape,source,address,format:0,offset:0,bytes:bytes.length});
    values.set(address,bytes);
  }
  // IDs 0 and 1 have identical embedding vectors. ID 2 has the same
  // final winner but different scores. Each history has a distinct key.
  add('embed_tokens.weight',[2,3],[1,0,1,0,0,1]);
  for(const p of museDecoder().program.ports){
    if(p.axes.length===1)add(p.role,[2],[0,0]);
    else add(p.role,[2,2],[1,0,0,1]);
  }
  add('model.language_model.norm.weight',[2],[0,0]);
  add('lm_head.weight',[2,3],[2,2,1,0,0,1]);
  if(repeat){
    add('inner.model.language_model.norm.weight',[2],[0,0]);
    add('inner.lm_head.weight',[2,2],[1,0,0,1]);
  }
  const read=(w,i,n)=>values.get(w.address).subarray(i,i+n);
  const shape={h:2,epsilon:1e-5,vocab:3,item:1};
  const layer={h:2,q:2,k:2,heads:1,groups:1,ff:2,d:2,epsilon:1e-5,postEpsilon:1e-8,
    queryScale:1,theta:1,window:2};
  return bindSequence(seq,read,undefined,undefined,({bind})=>{
    bind(museTextInput,shape);
    bind(museDecoder,layer);
    if(repeat)bind(museReadout,{...shape,vocab:2,multiplier,cap:20},'inner.');
    bind(museReadout,{...shape,multiplier,cap:20});
    return shape.vocab;
  });
}
const token=i=>Uint32Array.of(i);
function create(model=archive(),scope='comparison'){
  const owner=new AbortController(),signal=owner.signal;
  const family=readouts(model,[{signal,check:()=>signal.throwIfAborted()}]);
  const offer={module:readFileSync('dist/compiled-graph.wasm'),capacity:process.availableMemory()};
  const issue=request=>({...request,signal,receipt:identity(request)});
  const price=()=>serialSchedule([{id:'fixture',kind:'test',transportBytes:0,micros:1}],1);
  const host=family.selectBound({offers:[offer],scope,signal,issue,price});
  return {owner,host,start:()=>host.start(signal)};
}
function store(){
  const roots=new Set(),bytes=new Map(),owner=new AbortController();
  const lease=Object.freeze({scope:'test',signal:owner.signal,capacity:process.availableMemory(),
    authorize:r=>r.action==='retain'||roots.has(r.subject),
    put(k,v){if(bytes.has(k))return false;bytes.set(k,v.slice());return true;},get:k=>bytes.get(k)});
  return {lease,bytes,roots,owner};
}

test('the causal boundary precedes every independent stage of a composite readout',()=>{
  const simple=archive(),composite=archive(1,true);
  const a=simple.partition,b=composite.partition;
  assert.equal(a.boundary,b.boundary);
  assert.equal(a.hidden.binding,b.hidden.binding);
  assert.notEqual(a.scores.binding,b.scores.binding);
  assert.equal(a.selection.binding,b.selection.binding);
  const leaves=composite.instances.slice(b.boundary,-1).map(i=>i.stage.binding);
  assert.equal(b.scores.binding,identity({composition:leaves}));
  const fused=create(composite),cursor=fused.start();
  cursor.advance(token(2));
  assert.equal(cursor.token().token,0);
  fused.host.close();
});

test('equivalent residuals share the vocabulary without conflating histories',()=>{
  const {lease,roots}=store(),a=create();
  const x=a.start();
  const u=x.advance(token(0)),values=x.scores(),decision=x.token();
  const {pin}=x.retainScores(lease);
  roots.add(pin.address);
  a.host.close();
  const b=create(),y=b.start();
  const v=y.advance(token(1)),before=y.stats().products;
  assert.notEqual(u.key,v.key);
  y.restoreScores(pin,lease);
  const result=y.token();
  assert.equal(result.token,decision.token);
  assert.notEqual(result.key,decision.key);
  assert.deepEqual(y.scores(),values);
  assert.equal(y.stats().products,before);
  const copy=y.scores();
  copy.fill(NaN);
  assert.deepEqual(y.scores(),values);
  y.releaseScores();
  assert.deepEqual(y.scores(),values);
  assert.ok(y.stats().products>before);
  const z=b.start();
  z.advance(token(2));
  assert.equal(z.token().token,decision.token);
  assert.notDeepEqual(z.scores(),values);
  z.releaseScores();
  assert.throws(()=>z.restoreScores(pin,lease),/extent/);
  b.host.close();
  assert.equal(b.host.stats().rows.poolLiveBytes,0);
});

test('a new readout law preserves an authorized causal frontier and invalidates old scores',()=>{
  const a=archive(),b=archive(2),one=create(a),two=create(b);
  const {lease,roots}=store();
  const x=one.start(),y=two.start();
  assert.equal(a.partition.hidden.binding,b.partition.hidden.binding);
  assert.notEqual(a.partition.scores.binding,b.partition.scores.binding);
  x.advance(token(0));
  const values=x.scores(),h=x.retain(lease).pin,s=x.retainScores(lease).pin;
  roots.add(h.address);roots.add(s.address);
  one.host.close();
  assert.equal(y.restore(h,lease).key,h.key);
  assert.equal(y.stats().products,0);
  assert.notDeepEqual(y.scores(),values);
  y.releaseScores();
  assert.throws(()=>y.restoreScores(s,lease),/extent/);
  two.host.close();
});

test('restored authority follows cached scores and selection through retirement',()=>{
  const {lease,roots}=store(),a=create(),x=a.start();
  x.advance(token(0));
  const pin=x.retainScores(lease).pin;
  roots.add(pin.address);
  x.releaseScores();
  x.restoreScores(pin,lease);
  x.token();
  roots.clear();
  assert.throws(()=>x.token(),/Revoked/);
  assert.equal(a.host.stats().clients,0);
  const z=a.start();
  z.advance(token(0));
  const h=z.retain(lease).pin;
  roots.add(h.address);
  z.close();
  const y=a.start();
  y.restore(h,lease);
  y.token();
  roots.clear();
  assert.throws(()=>y.scores(),/Revoked/);
  assert.equal(a.host.stats().clients,0);
  a.host.close();
});

test('scope, physical integrity, provenance and grant revocation are independent',()=>{
  const a=create(),b=create(archive(),'execution'),{lease,roots,bytes}=store();
  const x=a.start();
  x.advance(token(0));
  const h=x.retain(lease).pin;
  roots.add(h.address);
  assert.throws(()=>b.start().restore(h,lease),/extent/);
  assert.throws(()=>a.start().restore({...h,key:identity('other')},lease),/causal/);
  bytes.get(h.address)[0]^=1;
  assert.throws(()=>a.start().restore(h,lease),/extent/);
  x.token();
  a.owner.abort();
  assert.throws(()=>x.token());
  assert.equal(a.host.stats().clients,0);
  b.host.close();
});

test('retirement of a score realization leaves separately authorized history live',()=>{
  const m=create(),x=m.start(),{lease,roots}=store();
  const first=x.advance(token(0)),s=x.retainScores(lease).pin;
  x.releaseScores();
  roots.add(s.address);
  x.restoreScores(s,lease);
  x.token();
  roots.clear();
  assert.equal(x.retain(lease).pin.key,first.key);
  x.releaseScores();
  assert.equal(x.advance(token(2)).position,first.position+1);
  m.host.close();
});

const report=process.argv[2]?JSON.parse(readFileSync(process.argv[2])):observations;
test('the previously paired Qwen frontier serves independent score and rank consumers',()=>{
  const {evaluate,restore,resolve}=report.qwen;
  const {save}=prior;
  const {target}=save.checkpoint.pin;
  for(const r of [evaluate,restore,resolve]){
    assert.equal(r.provider,save.provider);
    assert.equal(r.reference,save.source);
    assert.equal(r.history,target.key);
    assert.deepEqual(r.first,evaluate.first);
    assert.equal(r.first.token,save.checkpoint.pin.token);
    assert.deepEqual(r.prefix,[...save.inputs,...save.trajectory.slice(0,-1).map(t=>t.token)]);
    assert.deepEqual(r.score,evaluate.score);
    assert.equal(r.events[0].state,save.checkpoint.costs[0].writtenBytes);
    assert.equal(r.events[0].weights+r.events[0].products,0);
    assert.equal(r.events[3].transportBytes+r.events[3].products,0);
    assert.equal(r.released,0);
    assert.equal(r.events.length,r.telemetry.length);
    for(const [i,e] of r.events.entries())for(const [k,v] of Object.entries(e))
      assert.equal(r.telemetry[i]['prism.readout.'+k],v);
    assert.deepEqual(r.measurement.schedule,serialSchedule(r.events.slice(1,3),r.events[2].peakBytes));
  }
  assert.ok(evaluate.events[1].weights>0&&evaluate.events[1].products>0);
  assert.equal(restore.events[1].state,evaluate.events.at(-1).written);
  assert.equal(restore.events[1].weights+restore.events[1].products,0);
  const quotes=[evaluate,restore].map(r=>r.measurement);
  const chosen=quotes.find(q=>identity(q)===resolve.receipt);
  assert.ok(chosen);
  assert.equal(!!resolve.events[1].state,chosen.origin.kind==='restore');
  assert.deepEqual(resolve.estimate,timeline({steps:[]},chosen.schedule));
  const other=quotes.filter(q=>q!==chosen).map(q=>timeline({steps:[]},q.schedule));
  assert.ok(other.every(c=>resolve.estimate.micros<=c.micros||c.peakBytes>resolve.estimate.peakBytes));
  assert.deepEqual(resolve.trajectory,observations.qwen.resolve.trajectory);
  assert.equal(resolve.completion,observations.qwen.resolve.completion);
  assert.equal(resolve.tail[0],resolve.first.token);
  assert.notDeepEqual(resolve.tail,prior.branch.direct.trajectory.slice(1,1+resolve.tail.length).map(t=>t.token));
  for(const [i,t] of resolve.trajectory.entries()){
    assert.equal(t.position,target.position+resolve.tail.length+i);
    assert.ok(t.words>t.token&&t.scores);
  }
});

test('the trained dense prefix retains both KV states independently from the full bound head',()=>{
  const {save,resume}=report.muse;
  const full=importMuse(headers).bindText(()=>assert.fail('payload during admission'));
  assert.equal(save.full,full.greedy.binding);
  assert.equal(save.head,full.partition.scores.binding);
  assert.equal(save.depth,observations.muse.save.depth);
  assert.equal(save.operands,observations.muse.save.operands);
  assert.notEqual(save.model,save.full);
  for(const k of ['scope','head','reference','relation','provider','model','depth','positions'])
    assert.equal(save[k],resume[k]);
  assert.equal(save.released+resume.released,0);
  assert.equal(resume.restore.products+resume.restore.weights,0);
  assert.ok(resume.restore.history>0&&resume.restore.scores>0);
  assert.equal(save.events.length,save.positions);
  assert.equal(resume.events.length,save.events.length);
  for(const [i,s] of save.events.entries()){
    const r=resume.events[i];
    assert.equal(s.input,i?save.events[i-1].decision.token:headers.config.text_config.bos_token_id);
    for(const k of ['decision','hidden','trace','scores','observations','words']){
      assert.deepEqual(s[k],observations.muse.save.events[i][k]);
      if(i||['decision','hidden','scores'].includes(k))assert.deepEqual(s[k],r[k]);
    }
    assert.ok(s.words>headers.config.text_config.vocab_size);
  }
});

import {completion} from '../src/prism/completion.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import {dialogue,prompts} from '../src/prism/dialogue.mjs';

// Public fixture token labels map directly onto the dense model above.
function client(t){
  const {host,owner}=create();
  const sdk=createTelemetry(),signal=owner.signal;
  const vocabulary={binding:identity('test ordinals'),
    *encode(text){for(const c of text)yield Number(c);},
    piece(id){return {bytes:new TextEncoder().encode(String(id)),stop:false};}};
  const model=completion(host,vocabulary,sdk);
  t.after(async()=>{owner.abort();host.close();await sdk.shutdown();});
  return {model,sdk,owner,host,signal,options:{signal,stop:()=>true}};
}

test('a live dense frontier admits exact dependencies and retires its score array',async t=>{
  const {model,host,signal,options,sdk}=client(t);
  const live=model.conversation(signal);
  const [first]=live.generate('0',options);
  assert.equal(host.stats().clients,1);
  const before=host.stats().rows.products;
  assert.throws(()=>[...live.generate('1',options)],/Changed checkpoint/);
  assert.throws(()=>[...live.generate('0',{...options,resume:{}})],/Occupied/);
  assert.deepEqual([...live.generate('0',options)],[first]);
  assert.equal(host.stats().rows.products,before);
  assert.equal(host.stats().clients,1);
  const [next]=live.generate('02',options);
  assert.equal(next.position,1);
  assert.deepEqual([...model.generate('02',options)],[next]);
  const {spans}=await sdk.snapshot();
  const repeated=spans.find(s=>s.attributes['prism.completion.positions']===0);
  assert.equal(repeated.attributes['prism.completion.live_positions'],1);
  assert.equal(repeated.attributes['prism.completion.products'],0);
  live.close();
  assert.equal(host.stats().clients,0);
  assert.throws(()=>[...live.generate('02',options)]);
});

test('retiring restored scores keeps their authority on the decision until the next activation',()=>{
  const {lease,roots}=store(),a=create(),x=a.start();
  x.advance(token(0));
  const pin=x.retainScores(lease).pin;
  roots.add(pin.address);
  x.releaseScores();
  x.restoreScores(pin,lease);
  const decision=x.token();
  x.settle();
  assert.equal(a.host.stats().clients,1);
  assert.equal(x.token(),decision);
  roots.clear();
  assert.throws(()=>x.token(),/Revoked/);
  assert.equal(a.host.stats().clients,0);
  a.host.close();
});

test('interrupting a partial generation cannot publish an uncommitted frontier',t=>{
  const {model,signal,host,options}=client(t);
  const live=model.conversation(signal),g=live.generate('0',{signal,stop:()=>false});
  g.next();
  assert.throws(()=>live.generate('0',options).next(),/Occupied/);
  g.return();
  assert.ok(live.signal.aborted);
  assert.equal(host.stats().clients,0);
  assert.throws(()=>live.generate('00',options).next());
});

test('independent live capabilities can interleave, and revocation retires both',t=>{
  const {model,host,owner,signal,options}=client(t);
  const a=model.conversation(signal),b=model.conversation(signal);
  const [u]=a.generate('0',options),[v]=b.generate('1',options);
  assert.notEqual(u.hidden,v.hidden);
  assert.equal(host.stats().clients,2);
  const request=new AbortController();
  request.abort();
  assert.throws(()=>[...a.generate('00',{...options,signal:request.signal})]);
  assert.deepEqual([...a.generate('0',options)],[u]);
  owner.abort();
  assert.equal(host.stats().clients,0);
  assert.equal(host.stats().rows.poolLiveBytes,0);
  assert.throws(()=>[...b.generate('1',options)]);
});

test('framed requests respect split Unicode, embedded newlines and final unterminated records',async()=>{
  const data=Buffer.from(JSON.stringify('hé\n🙂')+'\r\n"ok"');
  assert.deepEqual(await Array.fromAsync(prompts([...data].map(b=>Uint8Array.of(b)))),
    [{input:'hé\n🙂'},{input:'ok'}]);
  for(const input of ['{}','""','null','not JSON','"\\ud800"',Buffer.from([255])])
    await assert.rejects(Array.fromAsync(prompts([Buffer.from(input)])));
});

test('a streamed conversation consumes requests on demand and releases the live cursor on return',async t=>{
  const {model,signal,host,options}=client(t);
  let count=0;
  async function* requests(){
    for(const input of ['0','02','021']){count++;yield {input};}
  }
  const stream=dialogue(model,requests(),options);
  assert.equal((await stream.next()).value.position,0);
  assert.equal(count,1);
  assert.equal((await stream.next()).value.position,1);
  assert.equal(count,2);
  await stream.return();
  assert.equal(host.stats().clients,0);
  assert.equal(count,2);
});
