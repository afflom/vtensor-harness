import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {qualify,order} from '../tools/qualification.mjs';
import {issue,resultOf,check,prepareCheck} from '../tools/qualify-flows.mjs';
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

test('an issued snapshot owns its evidence and checks every candidate afresh',()=>{
  const record=structuredClone(production);
  const plan=structuredClone(requests.production);
  const verify=prepareCheck(record);
  const seal=production.checkpoint.checkpointKappa;
  assert.equal(verify(plan),seal);
  const parent=record.prior[0].checkpoint;
  const edge=parent.steps.find(s=>s.requires.length);
  const consumer=plan.steps.find(s=>s.id===edge.id);
  // A caller may edit both graphs together, even through a shared array.
  consumer.requires=edge.requires;
  consumer.requires.pop();
  assert.throws(()=>verify(plan));
  assert.throws(()=>prepareCheck(record));
  record.checkpoint.checkpointKappa=parent.checkpointKappa;
  record.capacity.contradictions.length=0;
  assert.equal(verify(requests.production),seal);
  for(const change of [
    p=>p.action='resume',
    p=>p.initialCredits++,
    p=>p.steps.shift(),
    p=>p.steps.pop(),
    p=>p.steps.push({...p.steps[0],id:'suffix'}),
    p=>p.steps.at(-1).requires.reverse(),
    p=>p.steps.at(-1).requires.shift(),
    p=>p.steps.at(-1).payloadKappa=p.steps[0].payloadKappa
  ]){
    const edited=structuredClone(requests.production);
    change(edited);
    assert.throws(()=>verify(edited));
    assert.equal(verify(requests.production),seal);
  }
});

test('a new verification snapshot rechecks every part and issuer condition',()=>{
  for(const change of [
    r=>r.capacity.contradictions.length=0,
    r=>r.capacity.contradictions.push({code:'OTHER'}),
    r=>r.capacity.contradictions[0].prism='other',
    r=>r.capacity.code='OTHER',
    r=>delete r.capacity,
    r=>r.prior.length=0,
    r=>r.prior[0].checkpoint.specVersion+='-different',
    r=>r.prior[0].verification.verified=false,
    r=>r.prior[0].verification.admissionKernelVersion+='-changed',
    r=>r.verification.contradictions.push({}),
    r=>r.checkpoint.emissionReceipt.sourceModelKappa=r.prior[0].checkpoint.checkpointKappa,
    r=>r.checkpoint.steps[0].payloadKappa=r.prior[0].checkpoint.steps[0].payloadKappa
  ]){
    const record=structuredClone(production);
    change(record);
    assert.throws(()=>prepareCheck(record));
  }
});

test('edition, steps and returned seal come from one observation of each checkpoint',()=>{
  const {checkpoint,verification,capacity,prior}=structuredClone(production);
  let reads=0;
  const verify=prepareCheck({prior,capacity,verification,get checkpoint(){
    assert.equal(++reads,1);
    return checkpoint;
  }});
  assert.equal(verify(requests.production),production.checkpoint.checkpointKappa);
  assert.equal(reads,1);
});

test('imports preserve the positions of remote edges among local operands',()=>{
  const verify=prepareCheck(production);
  const plan=structuredClone(requests.production);
  const completed=new Set();
  let swaps=0;
  for(const {checkpoint} of [...production.prior,production]){
    const local=checkpoint.steps.slice(Number(completed.size>0)).map(s=>s.id);
    for(const id of local){
      const step=plan.steps.find(s=>s.id===id);
      for(let i=1;i<step.requires.length;i++){
        const [a,b]=step.requires.slice(i-1,i+1);
        if(completed.has(a)===completed.has(b))continue;
        step.requires.splice(i-1,2,b,a);
        assert.throws(()=>verify(plan),{code:'ERR_ASSERTION'});
        step.requires.splice(i-1,2,a,b);
        swaps++;
      }
    }
    for(const id of local)completed.add(id);
  }
  assert(swaps>0);
  assert.equal(verify(plan),production.checkpoint.checkpointKappa);
});
