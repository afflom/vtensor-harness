import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {timeline} from '../src/prism/schedule.mjs';
import planeSources from '../prism/planes-runtime.json' with {type:'json'};
const runtime=identity(planeSources);
import {frontierRecord,serialSchedule,priceFrontier} from '../src/prism/frontier.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import report from '../prism/frontier.json' with {type:'json'};
import answer from '../prism/frontier-text.json' with {type:'json'};
import proof from '../prism/planes-trunk.json' with {type:'json'};

const {head,tail,demand,scope,replay,restored,selected}=report;
const runs=[replay,restored,selected];
const target={key:replay.pin.key,demand};

test('the three processes agree on the causal chain and native follow-up scores',()=>{
  assert.equal(report.runtime,runtime);
  assert.equal(report.proof,identity(proof));
  assert.equal(report.reference,kappa(readFileSync('tools/prompt-reference.cpp')));
  assert.equal(answer.source,kappa(readFileSync('tools/frontier-text.cpp')));
  assert.equal(answer.report,identity(report));
  assert.equal(answer.text,' 5');
  assert.equal(report.dialogue,'User: 2+2?\nAssistant: 4\nUser: +1?\nAssistant:');
  assert.equal(scope,identity({purpose:'public frontier comparison',head}));
  assert.equal(demand,identity({scope,tail,follow:'greedy successor'}));
  assert.equal(replay.consumed,head.length);
  assert.ok(replay.events[0].products>0);
  assert.equal(restored.consumed,0);
  for(const run of runs){
    assert.equal(run.released,0);
    assert.equal(run.context,replay.context);
    assert.equal(run.provider,replay.provider);
    assert.deepEqual(run.pin,replay.pin);
    const [prefix,...suffix]=run.events;
    assert.equal(prefix.key,target.key);
    assert.deepEqual(run.events.map(e=>e.position),[head.length-1,head.length+tail.length-1,head.length+tail.length]);
    assert.deepEqual(suffix.map(e=>e.token),answer.tokens);
    assert.equal(run.attributes.length,run.events.length);
    for(const [i,e] of run.events.entries()){
      const ref=replay.events[i];
      assert.equal(e.key,ref.key);
      assert.equal(e.token,ref.token);
      assert.equal(e.transportBytes,e.checkpoint+e.state);
      for(const [k,v] of Object.entries(e))assert.equal(run.attributes[i]['prism.frontier.'+k],v);
      if(e.kind==='restore'){
        assert.equal(e.checkpoint+e.reads+e.products+run.consumed,0);
        assert.equal(e.state,replay.writing.writtenBytes);
        assert.equal(e.state,run.reading.readBytes);
        assert.ok(e.state>0);
      }else{
        assert.equal(e.scores,ref.scores);
        assert.equal(e.words,proof.comparisons[0].logits);
        assert.ok(e.words>0&&e.products>0);
        assert.equal(e.products,ref.products);
      }
    }
  }
});

test('the new process picks the least scheduled admissible measured plan through continuation',()=>{
  for(const r of runs){
    const {measurement:m}=r;
    const choice=r.consumed?{kind:'prefill'}:{kind:'restore',address:r.pin.address,store:{scope}};
    const peak=timeline({steps:[]},m.schedule).peakBytes;
    assert.ok(peak>0&&peak<=r.poolCapacityBytes);
    assert.deepEqual(m,frontierRecord(r.context,target,choice,serialSchedule(r.events,peak)));
  }
  const options=[replay,restored].map(r=>({receipt:identity(r.measurement),
    costs:timeline({steps:[]},r.measurement.schedule),kind:r.measurement.origin.kind}))
    .filter(o=>o.costs.peakBytes<=selected.poolCapacityBytes)
    .sort((a,b)=>a.costs.micros-b.costs.micros||a.costs.peakBytes-b.costs.peakBytes);
  assert.equal(selected.receipt,options[0].receipt);
  assert.deepEqual(selected.estimate,options[0].costs);
  assert.equal(selected.measurement.origin.kind,options[0].kind);
  assert.equal(selected.attributes[0]['prism.frontier.receipt'],selected.receipt);
  assert.equal(selected.attributes[0]['prism.frontier.estimate'],selected.estimate.micros);
});

test('a concurrent quote retains join dependencies and snapshots the trusted bytes',()=>{
  const {context}=selected;
  const tasks=['load','evaluate','join'].map((id,i)=>({id,kind:id,micros:i+1,transportBytes:i,
    lanes:[id],requires:i===2?['load','evaluate']:[]}));
  const schedule={tasks,resources:{load:0,evaluate:0,join:0},reservations:[{from:'load',through:'join',bytes:7}]};
  const choice={kind:'prefill',inputs:head};
  const measurement=frontierRecord(context,target,choice,schedule);
  const [option]=priceFrontier(context,target,[{...choice,measurement}],id=>{
    assert.equal(id,identity(measurement));
    measurement.schedule.tasks[0].micros=42;
    return true;
  });
  const observed=timeline({steps:[]},option.schedule);
  assert.equal(observed.micros,5);
  assert.equal(observed.workMicros,6);
  assert.equal(observed.transportBytes,3);
  assert.throws(()=>frontierRecord(context,target,choice,{...schedule,reservations:[]}),/Invalid/);
});
