import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {timeline} from '../src/prism/schedule.mjs';
import {serialSchedule} from '../src/prism/frontier.mjs';
import {verifiedGreedy} from '../src/prism/verification.mjs';
import {chooseGeneration,generationPrice} from '../src/prism/generation.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import proof from '../prism/prediction-residual.json' with {type:'json'};
import recorded from '../prism/decisions.json' with {type:'json'};

const data=process.argv[2]?JSON.parse(readFileSync(process.argv[2])):recorded;
const {branch,control,choice,save,resume}=data;
const binding=identity({op:'greedy'}),demand=identity({prompt:[5]});
function fixture(){
  const live=new Set(),inputs=[],predicted=[],calls=[];
  let active=true;
  function hold(position,key){
    const root={position,key};
    live.add(root);
    return root;
  }
  const release=h=>assert.ok(live.delete(h));
  const target=([id],prior)=>{
    inputs.push(id);
    return {successor:hold(prior?prior.position+1:0,identity({id,prior:prior?.key??null})),output:id};
  };
  target.release=release;
  target.prefill=entries=>{
    let last;
    for(const entry of entries){
      const next=target(entry,last?.successor);
      if(last)release(last.successor);
      last=next;
    }
    return last;
  };
  const readout=x=>({output:Uint32Array.of(x+1),successor:hold(0,identity({x}))});
  readout.release=release;
  const draft={release,prepare(pairs){
    let position=-1;
    for(const pair of pairs){calls.push(pair);position++;}
    return {successor:hold(position,'draft'),predict(){predicted.push(position);return 0;}};
  },advance(id,residual,prior){
    calls.push({id,residual});
    return {successor:hold(prior.position+1,'draft'),prediction:id+1};
  }};
  return {target,draft,readout,binding,live,inputs,predicted,calls,
    check(){if(!active)throw Error('revoked');},revoke(){active=false;}};
}

test('a verified stream uses only committed tokens and never runs ahead of demand',()=>{
  const f=fixture(),stream=verifiedGreedy(f,[4,5]);
  assert.equal(stream.next().value.token,6);
  assert.deepEqual(f.predicted,[]);
  assert.deepEqual(f.inputs,[4,5]);
  assert.equal(stream.next().value.accepted,false);
  assert.equal(stream.next().value.accepted,true);
  assert.deepEqual(f.inputs,[4,5,6,7]);
  assert.deepEqual(f.calls,[{id:5,residual:4},{id:6,residual:5},{id:7,residual:6}]);
  f.revoke();
  assert.throws(()=>stream.next(),/revoked/);
  assert.equal(f.live.size,0);
});

test('closing, empty prompts, wrong positions and malformed predictions cannot advance the target',()=>{
  const f=fixture();
  assert.throws(()=>verifiedGreedy(f,[]).next(),/Empty/);
  const short=verifiedGreedy(f,[8]);
  short.next();
  short.return();
  assert.deepEqual(f.predicted,[]);
  for(const fault of ['time','id']){
    const g=fixture(),prepare=g.draft.prepare;
    g.draft.prepare=pairs=>{
      const r=prepare(pairs);
      if(fault==='time')r.successor.position++;
      else r.predict=()=>-1;
      return r;
    };
    const stream=verifiedGreedy(g,[9]);
    assert.throws(()=>{stream.next();stream.next();},/Misaligned|ordinal/);
    assert.deepEqual(g.inputs,[9]);
    assert.equal(g.live.size,0);
  }
  assert.equal(f.live.size,0);
});

test('the trusted root binds both histories, the unconsumed token and authority',()=>{
  const {pin,root}=save.checkpoint;
  assert.equal(identity(pin),root);
  const lease={scope:pin.scope,signal:new AbortController().signal,authorize:()=>false};
  const run=(patch,grant=lease)=>{
    const f=fixture();
    return verifiedGreedy({...f,binding:pin.binding,resume:{pin:{...pin,...patch},root,lease:grant}});
  };
  for(const change of [{token:pin.forecast.prediction},{forecast:null},{decision:pin.target.key},
    {target:{...pin.target,address:pin.forecast.address}}])
    assert.throws(()=>run(change).next(),/Unbound/);
  assert.throws(()=>run({}).next(),/Unauthorized/);
  assert.throws(()=>run({},{...lease,scope:'another'}).next(),/Unbound/);
});

test('first decision checkpoints resume once, with or without a pending draft',()=>{
  for(const audit of [true,false]){
    const f=fixture(),lease={scope:'test',signal:new AbortController().signal,authorize:()=>true};
    if(!audit)delete f.draft;
    f.target.retain=h=>({address:h.key,equivalent:h.key,costs:{}});
    if(audit)f.draft.retain=h=>({pin:{prediction:0,key:h.key},costs:{}});
    const stream=verifiedGreedy(f,[5]);
    assert.equal(stream.next().value.token,6);
    const {done,value}=stream.next(lease);
    assert.ok(done);
    assert.equal(f.live.size,0);
    const g=fixture();
    if(!audit)delete g.draft;
    function root(key){
      const successor={key,position:0};
      g.live.add(successor);
      return {successor,costs:{},equivalent:key};
    }
    g.target.restore=key=>({...root(key),output:5});
    if(audit)g.draft.restore=pin=>({...root(pin.key),prediction:pin.prediction});
    const next=verifiedGreedy({...g,resume:{...value,lease}});
    const first=next.next().value;
    assert.equal(first.token,7);
    assert.equal(first.accepted,audit?false:undefined);
    assert.deepEqual(g.inputs,[6]);
    next.return();
    assert.equal(g.live.size,0);
  }
});

test('pricing enforces grant, capacity, evidence and requested observations independently',()=>{
  const trusted=new Set(),opened=[];
  const proposal=identity({op:'audit'});
  function quote(micros,bytes,head){
    const spec={binding,demand,provider:proof.provider,authority:identity({lease:true}),
      proposal:head,program:identity({audit:!!head})};
    const measurement=generationPrice(spec,serialSchedule([{id:'a',kind:'token',micros,transportBytes:0}],bytes));
    trusted.add(identity(measurement));
    return {...spec,capacity:bytes,measurement,enabled:()=>true,
      open(){opened.push(micros);throw Error('execution failed');}};
  }
  const a=quote(4,10,null),b=quote(9,12,proposal);
  const plan=(offers,extra)=>chooseGeneration({binding,demand,...extra},offers,r=>trusted.has(r));
  assert.equal(plan([b,a]).program,a.program);
  assert.equal(plan([a,b],{proposal}).program,b.program);
  assert.equal(plan([{...a,capacity:9},b]).program,b.program);
  assert.throws(()=>plan([a,b],{demand:binding}),/admissible/);
  assert.throws(()=>plan([a,b]).open(),/execution failed/);
  const pending=plan([b,a]);
  trusted.delete(pending.receipt);
  assert.throws(()=>pending.open(),/Revoked/);
  b.measurement.schedule.tasks[0].micros=1;
  assert.throws(()=>plan([a,b]),/admissible/);
  assert.deepEqual(opened,[4]);
});

const target=r=>r.trajectory.map(({position,token,key,scores})=>({position,token,key,scores}));
test('independent native controls agree at every committed and proposed decision',()=>{
  const source=kappa(readFileSync(new URL('../tools/verification-reference.cpp',import.meta.url)));
  for(const [name,runs] of Object.entries({branch,control})){
    const {direct,verified}=runs;
    assert.deepEqual(verified.trajectory,recorded[name].verified.trajectory);
    assert.equal(verified.prefix,direct.inputs.length-1);
    assert.equal(direct.targetPrefix,verified.prefix);
    assert.ok(verified.skipped>0);
    assert.equal(verified.trajectory[0].proposal,undefined);
    for(const t of verified.trajectory.slice(1)){
      assert.equal(t.token===t.proposal,t.accepted);
      assert.ok(t.draft&&t.scores);
    }
    for(const r of Object.values(runs)){
      assert.equal(r.source,source);
      assert.equal(r.receipt,identity(proof));
      assert.equal(r.provider,proof.provider);
      assert.equal(r.model,proof.binding);
      assert.equal(r.demand,direct.demand);
      assert.equal(r.completion,direct.completion);
      assert.deepEqual(target(r),target(direct));
      if(r!==direct)assert.deepEqual(r.trajectory,verified.trajectory);
      assert.equal(r.products,r.events.reduce((n,e)=>n+e.products,0));
      assert.deepEqual(r.schedule,serialSchedule(r.events,r.costs.peakBytes));
      assert.deepEqual(r.costs,timeline({steps:[]},r.schedule));
      assert.ok(r.costs.peakBytes<=r.grant);
    }
  }
  assert.ok(branch.verified.products<branch.eager.products);
  assert.ok(control.verified.trajectory.slice(1).every(s=>s.accepted));
});

test('restart after disagreement preserves every score and consumes no prior products',()=>{
  assert.equal(save.trajectory.at(-1).accepted,false);
  assert.equal(save.checkpoint.pin.token,save.trajectory.at(-1).token);
  assert.equal(save.checkpoint.pin.forecast.prediction,save.trajectory.at(-1).proposal);
  assert.deepEqual([...save.trajectory,...resume.trajectory],branch.verified.trajectory);
  assert.equal(save.completion+resume.completion,branch.verified.completion);
  assert.equal(resume.restore.products,0);
  assert.equal(resume.restore.weightBytes,0);
  assert.equal(resume.restore.bytes,save.checkpoint.costs.reduce((n,c)=>n+c.writtenBytes,0));
  assert.equal(save.products+resume.products,branch.verified.products);
});

test('a fresh selected execution matches its competing calibrations',()=>{
  const {capacity,selected,plan,audit}=choice;
  const alternatives=[branch.direct,branch.repeat].filter(r=>r.costs.peakBytes<=capacity);
  const winner=alternatives.find(r=>r.mode===selected.mode);
  assert.deepEqual(plan.costs,winner.costs);
  assert.equal(plan.costs.micros,Math.min(...alternatives.map(r=>r.costs.micros)));
  assert.equal(plan.program,identity({model:selected.model,mode:selected.mode}));
  assert.equal(audit.program,identity({model:selected.model,mode:'verified'}));
  assert.deepEqual(selected.trajectory,winner.trajectory);
});
