import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {qualify,order} from '../tools/qualification.mjs';
import {issue,resultOf,check} from '../tools/qualify-flows.mjs';
import {requests} from '../tools/leaf-contract.mjs';
import production from '../prism/production-flow.json' with {type:'json'};

function temp(t){
  const dir=mkdtempSync(join(tmpdir(),'prism-qualification-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('a dependency change re-evaluates its consumers while an unrelated witness survives',async t=>{
  const dir=temp(t),source=join(dir,'source'),out=join(dir,'prepared');
  writeFileSync(source,'first');
  const ran=[];
  const producer=(id,inputs=[],requires=[])=>({
    inputs,requires,outputs:[join(dir,id)],
    run(){ran.push(id);writeFileSync(join(dir,id),id);}
  });
  const rules={
    consumer:producer('consumer',[],['prepared']),
    independent:producer('independent'),
    prepared:producer('prepared',[source]),
    live:{run(){ran.push('live');}}
  };
  async function run(provider='a'){
    await qualify(rules,{dir,provider});
    return ran.splice(0);
  }
  assert.deepEqual(await run(),['prepared','consumer','independent','live']);
  assert.deepEqual(await run(),['live']);
  writeFileSync(source,'next');
  assert.deepEqual(await run(),['prepared','consumer','live']);
  writeFileSync(out,'corrupt');
  assert.deepEqual(await run(),['prepared','live']);
  assert.equal(readFileSync(out,'utf8'),'prepared');
  assert.deepEqual(await run('b'),['prepared','consumer','independent','live']);
});
test('invalid graphs and changing inputs cannot publish completion',async t=>{
  assert.throws(()=>order({a:{requires:['b']}}),/Missing producer/);
  assert.throws(()=>order({a:{requires:['a']}}),/Cyclic/);
  assert.throws(()=>order({a:{outputs:['r']},b:{outputs:['r']}}),/Conflicting/);
  const dir=temp(t),file=join(dir,'source');
  writeFileSync(file,'old');
  await assert.rejects(qualify({bad:{inputs:[file],outputs:[join(dir,'partial')],
    run(){writeFileSync(file,'new');writeFileSync(join(dir,'partial'),'partial');}
  }},{dir,provider:'fixture'}),/Inputs changed/);
  assert(!existsSync(join(dir,'bad.json')));
});
test('only a disclosed capacity refusal allows receipt partitioning',async ()=>{
  const refusal=value=>({result:{isError:true,structuredContent:value}});
  assert.throws(()=>resultOf(refusal({refused:true,contradictions:[]}),'prism_flow_run'));
  assert.throws(()=>resultOf(refusal(production.capacity),'prism_flow_verify'));
  const extra=structuredClone(requests.production);
  extra.steps[0].content='private';
  let attempts=0;
  await assert.rejects(issue(extra,()=>{attempts++;}));
  assert.equal(attempts,0);
  const prior=[...production.prior,production];
  let i=0,measured=false;
  const record=await issue(requests.production,async(name,args)=>{
    if(!measured){
      measured=true;
      assert.deepEqual(args,requests.production);
      return resultOf(refusal(production.capacity),name);
    }
    const {checkpoint,verification}=prior[i];
    if(name==='prism_flow_run'){
      assert.deepEqual(args.steps,checkpoint.steps.map(({id,payloadKappa,requires})=>({id,payloadKappa,requires})));
      return checkpoint;
    }
    assert.equal(name,'prism_flow_verify');
    assert.deepEqual(args.flowRun,checkpoint);
    i++;
    return verification;
  });
  assert.equal(i,prior.length);
  assert.equal(check(requests.production,record),production.checkpoint.checkpointKappa);
  const bad=structuredClone(record);
  bad.prior[0].checkpoint.specVersion+='-changed';
  assert.throws(()=>check(requests.production,bad),/Mixed Console/);
  const swapped=structuredClone(requests.production);
  swapped.steps.at(-1).requires.reverse();
  assert.throws(()=>check(swapped,record));
});

test('the installed OpenCode client exercised the admitted terminal order and exact successor',async()=>{
  const read=file=>JSON.parse(readFileSync('prism/'+file+'.json'));
  const {digest}=await import('../tools/qualification.mjs');
  const {turns,driver,fixture,modelKappa}=read('opencode-transport');
  assert.equal(modelKappa,read('harness-model').modelKappa);
  assert.equal(driver,await digest('tools/check-opencode-settlement.mjs'));
  assert.equal(fixture,true);
  assert.equal(turns.length,2);
  for(const [i,turn] of turns.entries()){
    assert.equal(turn.latency,read('lane-recovery').next.resolvedMs);
    assert.equal(turn.fixture,true);
    assert.equal(turn.turn,i+1);
    assert.ok(turn.tools>0);
    assert.deepEqual(turn.events,['idle','retain']);
  }
  assert(turns[1].messages>turns[0].messages);
  assert.equal(turns[1].tools,turns[0].tools);
  assert(turns[1].sameTemplate&&turns[1].extendsPrefix);
});

test('a concurrent trial is limited by physical workspace, not a previous peak',async()=>{
  const {listenerGrant}=await import('../tools/qualify-api.mjs');
  const workers=[{fixed:20,minimum:30,quote:200}];
  const prior={peak:2,observed:{peakChargedBytes:150,peakAnonBytes:95}};
  const quote=(bytes,threads=2)=>listenerGrant({bytes,threads},workers,prior);
  assert.equal(quote(99),undefined);
  assert.equal(quote(100,1),undefined);
  assert.deepEqual(quote(100),{bytes:100,graph:30});
  assert.deepEqual(quote(210),{bytes:200,graph:80});
  prior.observed.peakAnonBytes=50;
  assert.deepEqual(quote(210),{bytes:200,graph:80});
});
