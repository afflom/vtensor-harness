// Controlled interleavings for the generated runtime, using the actual file
// verifier and a private worker transport with externally gated restore.
import {mkdtemp,rm,writeFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
const root=resolve(process.argv[2]);
const {handoff}=await import(join(root,'src/native/handoff.mjs'));
const {conversations}=await import(join(root,'src/prism/conversation.mjs'));
const dir=await mkdtemp(join(tmpdir(),'prism-cut-'));
const reads=[],states=[],placements=[];
try{
  const config={args:[],cwd:join(dir,'worker')};
  const store=await handoff(config,[],0,{run:async(name,f)=>f({
    placement:(p,n)=>placements.push([p,n]),continuation:()=>{}
  })},{});
  const folder=config.args.at(-1);
  const parent={messages:[{role:'user',content:'one'}]};
  const context=conversations(identity('fixture'));
  const fork=name=>({messages:[...parent.messages,{role:'assistant',content:'two'},{role:'user',content:name}]});
  const gate=Promise.withResolvers(),both=Promise.withResolvers();
  const payload=Buffer.from('complete numerical state');
  const forks={branches:1,branch_bytes:1};
  function worker(name,tokens){
    const controller=new AbortController();
    return {signal:controller.signal,controller,waitIdle:async()=>{},async send(path,body){
      let value=[{id:0}];
      if(path==='/slots?prism=extent'){
        states.push('extent');
        value=[{id:0,bytes:payload.length,cuts:[2],tokens:[4,5,6]}];
      }else if(path==='/apply-template')value={prompt:name};
      else if(path==='/tokenize')value={tokens};
      else if(path.endsWith('=save')){
        states.push('save');
        await writeFile(join(folder,body.filename),payload);
        value={n_saved:3,n_written:payload.length,...forks};
      }else if(path.endsWith('=restore')){
        reads.push(name);
        if(reads.length===2)both.resolve();
        await gate.promise;
        controller.signal.throwIfAborted();
        value={n_restored:3,n_read:payload.length,...forks};
      }else assert.equal(path,'/slots');
      return Object.assign([Buffer.from(JSON.stringify(value))],{statusCode:200});
    }};
  }
  await store.bind(worker('primary'));
  (await store.begin(parent,context(parent,'grant')))();
  async function peer(name,tokens=[4,5,7],owner='grant',body=fork(name)){
    const lane=store.attach({args:[]}),host=worker(name,tokens);
    await lane.bind(host);
    return {host,request:lane.begin(body,context(body,owner))};
  }
  for(const request of [await peer('authority',undefined,'other'),
      await peer('template',undefined,undefined,{...fork('tools'),tools:[{type:'function',function:{name:'x'}}]}),
      await peer('no-consent',undefined,undefined,{...fork('no'),cache_prompt:false}),
      await peer('coordinates',[4,6,7])])await request.request;
  assert.deepEqual(reads,[]);
  assert.deepEqual(states,['extent','save']);
  const a=await peer('a'),b=await peer('b');
  await both.promise;
  a.host.controller.abort();
  gate.resolve();
  const results=await Promise.allSettled([a.request,b.request]);
  assert.equal(results[0].reason.name,'AbortError');
  assert.equal(typeof results[1].value,'function');
  assert.deepEqual(placements,[['joined-restore',2]]);
  const file=(await readdir(folder)).find(f=>f.endsWith('.bin'));
  await writeFile(join(folder,file),Buffer.alloc(payload.length));
  await assert.rejects((await peer('corruption')).request,/Invalid native continuation/);
  assert.deepEqual(reads,['a','b']);
  await store.close(false);
  assert.deepEqual(await readdir(folder),[]);
  console.log(JSON.stringify({states,reads,placements}));
}finally{await rm(dir,{recursive:true,force:true});}
