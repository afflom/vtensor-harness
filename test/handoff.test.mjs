import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,readdirSync,readFileSync} from 'node:fs';
import {handoff} from '../src/native/handoff.mjs';
import {product} from '../src/prism/qwen.mjs';
import {identity} from '../src/prism/intent.mjs';
import proof from '../prism/continuity-flow.json' with {type:'json'};
import production from '../prism/production-flow.json' with {type:'json'};

test('continuity seal is issued for the production spec and unchanged obligations',()=>{
  const {emissionReceipt,checkpointKappa,...body}=proof.checkpoint;
  assert.equal(identity(body),checkpointKappa);
  assert.equal(body.specVersion,production.checkpoint.specVersion);
  assert.equal(body.admissionKernelVersion,production.checkpoint.admissionKernelVersion);
  assert.equal(emissionReceipt.specVersion,body.specVersion);
  assert.equal(emissionReceipt.outputBlake3,checkpointKappa);
  assert.equal(emissionReceipt.sourceModelKappa,checkpointKappa);
  assert.equal(proof.verification.verified,true);
});

function service(t,forks={branches:0,branch_bytes:0}){
  const root=mkdtempSync(join(tmpdir(),'test-transfer-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const unit=join(root,product.id);
  mkdirSync(unit,{mode:0o700});
  const env={XDG_RUNTIME_DIR:root,RUNTIME_DIRECTORY:unit};
  const calls=[],spans=[],restored=[];
  let tokens=[1,2,3,4,5],requested=[1,2,3,4,5,6];
  const sdk={run:(name,task)=>task({placement(){},continuation:(n,b)=>spans.push({name,n,b})})};
  async function open(worker='a'){
    const config={args:[]};
    const store=await handoff(config,[{path:'bin/llama-server',kappa:identity(worker)}],1,sdk,env);
    const dir=config.args.at(-1);
    await store.bind({
      signal:new AbortController().signal,waitIdle:async()=>{},
      async send(path,body){
        let sample=[{id:7}];
        if(path==='/slots?prism=extent')sample=[{id:7,tokens,cuts:forks.branches?[2]:[],bytes:7}];
        if(path==='/apply-template')sample={prompt:'synthetic'};
        else if(path==='/tokenize')sample={tokens:requested};
        else if(body){
          const action=path.split('=').at(-1);calls.push(action);
          if(action==='save'){
            writeFileSync(join(dir,body.filename),'payload');
            sample={n_saved:tokens.length,n_written:7,...forks};
          }else {
            const record=JSON.parse(readFileSync(join(dir,body.filename.replace(/\.bin$/,'.json')),'utf8'));
            restored.push(record.positions);
            sample={n_restored:record.positions,n_read:7,...forks};
          }
        }
        return Object.assign([Buffer.from(JSON.stringify(sample))],{statusCode:200});
      },
    });
    return {store,dir};
  }
  return {open,calls,spans,restored,state(value){tokens=value;},request(value){requested=value;}};
}
const start={messages:[{role:'user',content:'initial'}]};
const next={messages:[...start.messages,{role:'assistant',content:'response'},{role:'user',content:'continue'}]};

test('retirement invalidates the old handoff before a new claim can settle',async t=>{
  const {open,calls}=service(t);
  const {store}=await open();
  (await store.begin(start))();
  store.invalidate();
  await store.close(true);
  assert.deepEqual(calls,[]);
});

test('native handoff requires settlement, reload, private service scope and matching history',async t=>{
  const {open,calls,spans}=service(t);
  assert.equal(await handoff({},[],1,{},{}),undefined);
  const first=await open();
  await first.store.begin(start);
  await first.store.close(true);
  assert.deepEqual(calls,[]);
  (await first.store.begin(start))();
  await first.store.close(false);
  assert.deepEqual(readdirSync(first.dir),[]);
  (await first.store.begin(start))();
  await first.store.close(true);
  const second=await open();
  await second.store.begin({messages:[{role:'user',content:'different'},...next.messages]});
  await second.store.begin({...next,cache_prompt:false});
  assert.deepEqual(calls,['save']);
  (await second.store.begin(next))();
  await second.store.begin(next);
  assert.deepEqual(calls,['save','restore']);
  assert.deepEqual(spans.map(s=>[s.n,s.b]),[[5,7],[5,7]]);
  assert.equal(readdirSync(second.dir).length,2);
  await second.store.close(false);
  assert.deepEqual(readdirSync(second.dir),[]);
});

test('changed payload is refused before the worker reads it, and incompatible workers receive no state',async t=>{
  const {open,calls}=service(t);
  const first=await open();
  (await first.store.begin(start))();
  await first.store.close(true);
  const second=await open();
  writeFileSync(join(second.dir,readdirSync(second.dir).find(f=>f.endsWith('.bin'))),'mutated');
  await assert.rejects(second.store.begin(next),/Invalid native/);
  assert.deepEqual(calls,['save']);
  const third=await open('changed');
  await third.store.begin(next);
  assert.deepEqual(readdirSync(third.dir),[]);
  assert.deepEqual(calls,['save']);
});

test('a persisted fork requires matching authority, template and ancestry before numerical resolution',async t=>{
  const forks={branches:1,branch_bytes:3};
  const {open,calls}=service(t,forks);
  const {conversations}=await import('../src/prism/conversation.mjs');
  const context=conversations(product.root);
  const a={messages:[{role:'system',content:'task'},{role:'user',content:'A'}]};
  const b={messages:[a.messages[0],{role:'user',content:'B'}]};
  const template={...b,tools:[{type:'function',function:{name:'next'}}]};
  const one=await open();
  (await one.store.begin(a,context(a,'first')))();
  await one.store.close(true);
  const two=await open();
  await two.store.begin(b,context(b,'second'));
  await two.store.begin(template,context(template,'first'));
  await two.store.begin(next,context(next,'first'));
  assert.deepEqual(calls,['save']);
  await two.store.begin(b,context(b,'first'));
  assert.deepEqual(calls,['save','restore']);
});

test('a partial fork restoration cannot be credited as verified',async t=>{
  const forks={branches:1,branch_bytes:3};
  const {open}=service(t,forks);
  const one=await open();
  (await one.store.begin(start))();
  await one.store.close(true);
  const two=await open();
  forks.branches=forks.branch_bytes=0;
  await assert.rejects(two.store.begin(next),/Invalid native continuation/);
});

test('the packaged recurrent fork survives process replacement under a different graph reservation',async()=>{
  const {default:trial}=await import('../prism/fork-restart.json',{with:{type:'json'}});
  const {default:worker}=await import('../prism/worker-restart.json',{with:{type:'json'}});
  for(const key of ['modelKappa','runtime','weights'])assert.equal(trial[key],worker[key]);
  const {live,resumed,control,save,restore}=trial;
  assert.ok(save.branches>0&&save.branch_bytes>0);
  assert.equal(restore.branches,save.branches);
  assert.equal(restore.branch_bytes,save.branch_bytes);
  assert.equal(restore.n_read,save.n_written);
  assert.ok(live.cached>0&&resumed.fresh>0);
  assert.equal(resumed.cached,live.cached);
  assert.equal(control.cached,0);
  assert.equal(control.fresh,resumed.fresh+resumed.cached);
  assert.equal(live.scores,control.scores);
  assert.equal(resumed.scores,control.scores);
  for(const {memory:m} of [live,resumed,control]){
    assert.equal(m.fixed,m.live-m.workspace+m.swap-m.backing);
    assert.ok(m.quote>=m.fixed+m.mapped);
  }
});

test('two authorities start cold independently and retain their own exact continuations',async()=>{
  const {default:{control,candidate}}=await import('../prism/authority-trial.json',{with:{type:'json'}});
  const {default:trial}=await import('../prism/worker-restart.json',{with:{type:'json'}});
  const {default:pair}=await import('../prism/ordered-row-trial.json',{with:{type:'json'}});
  assert.equal(control.modelKappa,pair.reference.modelKappa);
  assert.equal(candidate.modelKappa,pair.candidate.modelKappa);
  assert.equal(candidate.modelKappa,trial.modelKappa);
  assert.equal(control.input,candidate.input);
  for(const build of [control,candidate]){
    assert.equal(build.weights,trial.weights);
    for(const {initial,continuation} of [build.original,build.replacement]){
      assert.equal(initial.cached,0);
      assert.ok(continuation.cached>0);
      for(const [sample,oracle] of [[initial,trial.first],[continuation,trial.control]]){
        assert.ok(sample.elapsedMs>0);
        for(const key of ['answer','scores','fresh','cached','generated'])assert.equal(sample[key],oracle[key]);
      }
    }
  }
});

test('a terminated temporary worker leaves an executable successor for an independent worker',async()=>{
  const {default:lanes}=await import('../prism/lane-recovery.json',{with:{type:'json'}});
  const {default:worker}=await import('../prism/worker-restart.json',{with:{type:'json'}});
  for(const field of ['modelKappa','weights','runtime'])assert.equal(lanes[field],worker[field]);
  const [retained,restored]=lanes.transfers;
  assert.equal(retained.name,'prism.continuation.retain');
  assert.equal(restored.name,'prism.continuation.restore');
  assert.equal(retained.bytes,restored.bytes);
  assert.equal(retained.positions,lanes.next.cached);
  assert.ok(retained.bytes>0&&lanes.next.cached>0);
  for(const [actual,reference] of [[lanes.first,worker.first],[lanes.next,worker.control]]){
    for(const key of ['answer','scores','fresh','cached','generated'])assert.equal(actual[key],reference[key]);
    assert.ok(actual.graphs>0&&actual.elapsedMs>=actual.resolvedMs);
  }
});

test('the first authorized prefill serves a different tool-enabled turn, live and after restart',async()=>{
  const {default:trial}=await import('../prism/prefill.json',{with:{type:'json'}});
  const {default:prior}=await import('../prism/prefill-v0.7.41.json',{with:{type:'json'}});
  const {default:worker}=await import('../prism/fork-restart.json',{with:{type:'json'}});
  for(const key of ['modelKappa','runtime','weights'])assert.equal(trial[key],worker[key]);
  assert.equal(prior.weights,trial.weights);
  assert.equal(prior.boundary,trial.boundary);
  assert.equal(prior.save.branches,0);
  assert.equal(trial.retirementWithoutStorage,true);
  assert.equal(trial.retired,trial.control.fresh);
  assert.equal(trial.disabledBranches,0);
  const {boundary,save,restore,control}=trial;
  assert.ok(boundary>0&&boundary<trial.original.fresh);
  assert.equal(trial.original.cached,0);
  assert.equal(control.cached,0);
  assert.ok(save.branches>0&&save.branch_bytes>0);
  assert.equal(save.n_saved,trial.original.fresh);
  assert.equal(restore.n_restored,save.n_saved);
  assert.equal(restore.n_read,save.n_written);
  assert.equal(restore.branches,save.branches);
  assert.equal(restore.branch_bytes,save.branch_bytes);
  for(const key of ['original','divergent','resumed','control']){
    const before=prior[key],after=trial[key];
    assert.equal(before.cached,0);
    assert.equal(after.fresh+after.cached,before.fresh);
    assert.equal(after.scores,before.scores);
    assert.ok(after.ms>0&&before.ms>0);
  }
  for(const row of [trial.divergent,trial.resumed]){
    assert.equal(row.cached,boundary);
    assert.ok(row.fresh>0);
    assert.equal(row.fresh+row.cached,control.fresh);
    assert.equal(row.scores,control.scores);
  }
});

test('select the longest authorized exact coordinate across multiple retired workers',async t=>{
  const {open,state,request,restored,calls}=service(t);
  const {store}=await open();
  const suffix={messages:[...next.messages,{role:'assistant',content:'result'},{role:'user',content:'third'}]};
  state([1,2]);
  (await store.begin(start))();
  await store.park();
  (await store.begin(next))();
  state([1,2,3,4,5]);
  await store.park();
  const other=await open();
  request([1,2,3,4,5,6]);
  await other.store.begin(suffix);
  request([1,2,9,4,5,6]);
  await other.store.begin(suffix);
  request([0,2,3,4,5,6]);
  await other.store.begin(suffix);
  assert.deepEqual(restored,[2,5,2]);
  assert.deepEqual(calls,['save','restore','save','restore','restore']);
});
