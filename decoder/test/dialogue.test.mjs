import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

function load(name){
  const source=process.argv[2]&&name==='prism/dialogue'?process.argv[2]:name+'.json';
  return JSON.parse(readFileSync(source));
}
test('live and restored frontiers agree at every decision, while reader and state volumes remain separate',()=>{
  const {node,resume,fresh}=load('prism/raw');
  const {dialogue,warm,cli,muse}=load('prism/dialogue');
  const before=load('prism/readouts').muse.save;
  const [a,b]=dialogue.requests;
  const attr=(s,k)=>s.telemetry['prism.completion.'+k];
  const sum=(r,k)=>r.steps.reduce((n,s)=>n+attr(s,k),0);
  const semantics=r=>({prompt:r.prompt,ids:r.ids,text:r.text,steps:r.steps.map(({micros,telemetry,...s})=>s)});
  for(const run of [warm,dialogue]){
    assert.equal(run.bundle,resume.bundle);
    assert.equal(run.released,0);
    for(const key of ['provider','reference','receipt','runtime','binding','lexicon'])
      assert.equal(run[key],node[key]);
    assert.deepEqual(run.requests.map(semantics),node.requests.slice(1).map(semantics));
    for(const r of run.requests){
      assert.ok(r.counters.peak+run.opening.reserved<=run.opening.capacity);
      assert.equal(sum(r,'products'),r.counters.products);
    }
  }
  assert.deepEqual(warm.grant,node.checkpoint);
  assert.equal(dialogue.grant,undefined);
  assert.equal(dialogue.checkpoint,undefined);
  const prefix=node.checkpoint.pin.position+1;
  assert.equal(attr(b.steps[0],'live_positions'),prefix);
  assert.equal(attr(warm.requests[1].steps[0],'restored_positions'),prefix);
  for(const {steps} of dialogue.requests)for(const row of steps){
    assert.equal(attr(row,'written_bytes'),undefined);
    assert.equal(attr(row,'restore_bytes'),undefined);
  }
  assert.equal(sum(b,'positions'),b.ids.length-prefix+b.steps.length-1);
  assert.equal(sum(b,'products'),sum(resume.requests[0],'products'));
  assert.equal(sum(b,'products'),sum(warm.requests[1],'products'));
  assert.ok(sum(b,'products')<sum(fresh.requests[0],'products'));
  for(const run of [dialogue,warm,node,resume,fresh])for(const r of run.requests){
    const total=sum(r,'transport_bytes');
    assert.equal(r.counters.transport,total);
    assert.equal(total,sum(r,'fixed_bytes')+sum(r,'routed_bytes')+
      sum(r,'fixed_reread_bytes')+sum(r,'routed_reread_bytes'));
    assert.equal(total,sum(r,'authentication_bytes')+sum(r,'reader_bytes'));
    assert.equal(sum(r,'staged_bytes'),0);
    assert.equal(r.steps.map(s=>s.text).join(''),r.text);
    for(const s of r.steps){
      assert.equal(s.telemetry['vtensor.outcome'],'ok');
      assert.equal(attr(s,'binding'),node.binding);
      for(const key of ['io_micros','verification_micros','direct_bytes','avoided_bytes'])
        assert.ok(Number.isFinite(attr(s,key))&&attr(s,key)>=0);
    }
  }
  assert.equal(cli.length,dialogue.requests.length);
  for(const [i,stream] of cli.entries()){
    const {text,steps}=dialogue.requests[i];
    assert.equal(stream.answer,text);
    const output=({text,finish,terminal,position})=>({text,finish,terminal,position});
    assert.deepEqual(stream.steps.map(output),steps.map(output));
  }
  for(const key of ['reference','provider','scope','depth','positions','operands','model','full','head','relation','released'])
    assert.equal(muse[key],before[key]);
  assert.equal(muse.events.length,before.events.length);
  for(const [i,event] of muse.events.entries()){
    for(const key of ['input','decision','hidden','observations','words','trace','scores','products'])
      assert.deepEqual(event[key],before.events[i][key]);
    assert.equal(event.reuse.products,0);
    assert.equal(event.reuse.weights,0);
    assert.equal(event.reuse.clients,1);
  }
});
test('the recorded continuation consumed fewer checkpoint bytes with the projection memory intact',()=>{
  const saved=JSON.parse(readFileSync('prism/dialogue.json'));
  const cold=load('prism/raw').resume.requests[0];
  for(const run of [saved.dialogue,saved.warm]){
    const turn=run.requests[1];
    assert.ok(turn.counters.transport<cold.counters.transport);
    assert.equal(turn.counters.products,cold.counters.products);
  }
});
