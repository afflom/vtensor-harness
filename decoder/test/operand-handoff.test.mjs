import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {runtime} from '../src/prism/decoder-admission.mjs';
import {source} from '../tools/operand-proofs.mjs';
import {operands} from '../src/prism/operand-proofs.mjs';
import {operandArena,link} from '../src/prism/operand-link.mjs';
import oracle from '../prism/grouped-prompt.json' with {type:'json'};
import previous from '../prism/planes-runtime.json' with {type:'json'};

test('the authorized link changes only the memory binding and isolates private guest state',()=>{
  assert.equal(source(),readFileSync('src/prism/operand-proofs.mjs','utf8'));
  assert.notEqual(runtime,identity(previous));
  const prefix=Math.max(...Object.values(operands.images).map(p=>p.prefix));
  const arena=operandArena(prefix);
  arena.api.memory.grow(1);
  const bytes=new Uint8Array(arena.api.memory.buffer);
  bytes[prefix]=123;
  for(const name of ['compiled','oriented','grouped']){
    const program=readFileSync('dist/'+name+'-graph.wasm');
    const proof=operands.images[kappa(program)];
    assert.ok(Object.isFrozen(proof));
    assert.equal(kappa(link(program).image),proof.image);
    assert.throws(()=>arena.activate(program.subarray(1),proof));
    assert.throws(()=>arena.activate(program,{...proof,image:proof.program}));
    arena.activate(program,proof);
    assert.throws(()=>arena.activate(program,proof));
    assert.equal(bytes[prefix],123);
    for(const [tag,format] of Object.entries(operands.views[proof.format]))
      assert.equal(arena.api.row_bytes(+tag,format.lanes),format.bytes);
    arena.park();
    assert.ok(!arena.active()&&bytes.subarray(0,prefix).every(x=>x===0));
    assert.throws(()=>arena.api.row_bytes(0,1));
  }
});

test('an execution lease cannot consume a foreign signed layout',()=>{
  const raw=readFileSync('dist/compiled-graph.wasm');
  const bytes=readFileSync('dist/ranked-graph.wasm');
  const proof=operands.images[kappa(bytes)];
  const arena=operandArena(proof.prefix,proof.prepared);
  assert.throws(()=>arena.activate(raw,operands.images[kappa(raw)]),/Incompatible/);
  assert.throws(()=>arena.activate(bytes,{...proof,prepared:proof.format}),/Incompatible/);
  arena.activate(bytes,proof);
  arena.park();
  assert.throws(()=>arena.api.rank_stride(0,1));
});

for(const name of ['operand-handoff','operand-reverse','rank-handoff','rank-reverse'])test(name+' preserves all score bits across program replacement',()=>{
  const run=JSON.parse(readFileSync('prism/'+name+'.json'));
  assert.equal(run.runtime,runtime);
  assert.deepEqual(run.prompt,oracle.prompt);
  const [writer,warm,cold]=run.events;
  const [first,next]=oracle.selected.events;
  const [initial,renewed]=run.leases;
  for(const key of ['program','provider','authority','image','evidence'])assert.notEqual(initial[key],renewed[key]);
  for(const key of ['projection','scope','representation','subject'])assert.equal(initial[key],renewed[key]);
  assert.deepEqual(run.leases[2],renewed);
  if(name.startsWith('rank-')){
    assert.equal(initial.prepared,renewed.prepared);
    assert.equal(initial.prepared,identity(operands.layouts[initial.prepared]));
    const initialCall=writer.calls[0],reused=warm.calls[1];
    assert.ok(initialCall.rank_published>0&&initialCall.rank_live>0);
    assert.equal(warm.calls[0].rank_live,initialCall.rank_live);
    assert.ok(reused.rank_inheritedReads>0&&reused.rank_inheritedReads<=reused.rank_reads);
    assert.ok(reused.rank_inheritedBytes>0&&reused.rank_inheritedBytes<=initialCall.rank_live);
    assert.equal(cold.calls[1].rank_inheritedReads,0);
    assert.equal(cold.calls[1].rank_inheritedBytes,0);
    for(const call of [initialCall,reused,cold.calls[1]]){
      assert.ok(call.rank_startupMicros>0&&call.rank_observedMicros>0);
      assert.ok(call.rank_live<=call.resident);
    }
  }
  assert.equal(warm.before.resident,writer.held.resident);
  assert.ok(writer.held.resident>0);
  assert.equal(warm.before.opens,1);
  assert.equal(warm.held.opens,2);
  assert.equal(run.retired.live,0);
  assert.equal(cold.before.resident,0);
  let i=0;
  for(const [index,event] of run.events.entries()){
    const lease=run.leases[index],proof=operands.images[lease.program];
    assert.equal(proof.image,lease.image);
    assert.equal(proof.format,lease.representation);
    assert.equal(proof.evidence,lease.evidence);
    for(const key of ['program','authority','provider'])assert.equal(event[key],lease[key]);
    assert.ok(event.admitted.attached&&!event.held.attached&&!event.held.occupied);
    assert.ok(event.link>0&&event.link<=event.admission);
    assert.ok(event.total>=event.calls.reduce((sum,c)=>sum+c.micros,event.admission+event.release));
    for(const call of event.calls){
      const attrs=run.attributes[i++];
      assert.equal(attrs['vtensor.outcome'],'ok');
      for(const [key,value] of Object.entries(call))assert.equal(attrs['prism.operands.'+key],value);
      assert.ok(call.resident<=call.live&&call.live<=call.peak&&call.peak<=call.limit);
      if(call.kind==='restore'||call.kind==='retain'){
        assert.equal(call.products+call.reads+call.transportBytes,0);
        assert.equal(call.stateBytes,writer.calls[1].stateBytes);
        assert.ok(call.stateBytes>0);
        if(call.kind==='restore')assert.equal(call.successor,first.successor);
      }else{
        const expected=event===writer?first:next;
        for(const key of ['successor','position','token','words','scores'])assert.equal(call[key],expected[key]);
        const {compression,attention,layers,predictions,recurrent}=JSON.parse(readFileSync('prism/trunk.json')).parameters;
        const positions=event===writer?run.prompt.map((_,i)=>i):[next.position];
        const avoided=positions.reduce((n,i)=>n+compression.slice(0,layers-predictions)
          .filter((pool,j)=>!recurrent[j]&&pool&&Math.floor((i+1)/pool)*pool<=attention.top).length,0);
        assert.equal(call.elidedProducts,avoided);
        assert.equal(call.products,expected.products-avoided);
      }
    }
  }
  assert.equal(i,run.attributes.length);
  assert.equal(warm.calls[0].resident,writer.held.resident);
  assert.ok(warm.calls[1].transportBytes<cold.calls[1].transportBytes);
  const winner=warm.total<cold.total?warm:cold;
  assert.equal(run.decision.costs.micros,winner.total);
  assert.equal(run.decision.trial,winner.trial);
  assert.equal(run.decision.costs.transportBytes,winner.calls[0].stateBytes+winner.calls[1].transportBytes);
});
