import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtempSync,mkdirSync,rmSync,writeFileSync,readdirSync} from 'node:fs';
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

function service(t){
  const root=mkdtempSync(join(tmpdir(),'test-transfer-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const unit=join(root,product.id);
  mkdirSync(unit,{mode:0o700});
  const env={XDG_RUNTIME_DIR:root,RUNTIME_DIRECTORY:unit};
  const calls=[],spans=[];
  const sdk={run:(name,task)=>task({continuation:(n,b)=>spans.push({name,n,b})})};
  async function open(worker='a'){
    const config={args:[]};
    const store=await handoff(config,[{path:'bin/llama-server',kappa:identity(worker)}],1,sdk,env);
    const dir=config.args.at(-1);
    await store.bind({
      signal:new AbortController().signal,waitIdle:async()=>{},
      async send(path,body){
        let sample=[{id:7}];
        if(body){
          const action=path.split('=').at(-1);calls.push(action);
          if(action==='save'){
            writeFileSync(join(dir,body.filename),'payload');
            sample={n_saved:5,n_written:7};
          }else sample={n_restored:5,n_read:7};
        }
        return Object.assign([Buffer.from(JSON.stringify(sample))],{statusCode:200});
      },
    });
    return {store,dir};
  }
  return {open,calls,spans};
}
const start={messages:[{role:'user',content:'initial'}]};
const next={messages:[...start.messages,{role:'assistant',content:'response'},{role:'user',content:'continue'}]};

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
  await second.store.begin(next);
  await second.store.begin(next);
  assert.deepEqual(calls,['save','restore']);
  assert.deepEqual(spans.map(s=>[s.n,s.b]),[[5,7],[5,7]]);
  assert.deepEqual(readdirSync(second.dir),[]);
});

test('changed payload is refused before the worker reads it, and incompatible workers receive no state',async t=>{
  const {open,calls}=service(t);
  const first=await open();
  (await first.store.begin(start))();
  await first.store.close(true);
  const second=await open();
  writeFileSync(join(second.dir,'continuation.bin'),'mutated');
  await assert.rejects(second.store.begin(next),/Invalid native/);
  assert.deepEqual(calls,['save']);
  const third=await open('changed');
  await third.store.begin(next);
  assert.deepEqual(readdirSync(third.dir),[]);
  assert.deepEqual(calls,['save']);
});
