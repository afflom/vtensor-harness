// Place causal barriers on private fixture I/O instead of guessing sleeps.
// The scheduler, file publication, hashing and receipt reader are production.
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import {identity} from '../../src/prism/intent.mjs';
const root=resolve(process.argv[2]);
const {handoff}=await import(join(root,'src/native/handoff.mjs'));
const {conversations}=await import(join(root,'src/prism/conversation.mjs'));
const dir=await mkdtemp(join(tmpdir(),'prism-producer-'));
const {createReadStream}=fs;
const gate=()=>Promise.withResolvers();
const writing=gate(),saved=gate(),hashing=gate(),verified=gate(),rendered=gate();
const events=[],withdrawing=gate();
const mark=name=>{assert(!events.includes(name));events.push(name);};
try{
  const config={args:[],cwd:join(dir,'worker')};
  const store=await handoff(config,[],0,{run:async(name,f)=>f({
    placement(){},continuation(){}
  })},{});
  const folder=config.args.at(-1);
  const context=conversations(identity('test-weights'));
  const user=content=>({role:'user',content});
  const parent={messages:[user('a')]};
  const branch={messages:[...parent.messages,{role:'assistant',content:'b'},user('c')]};
  const payload=Buffer.from('complete numerical continuation');
  const forks={branches:1,branch_bytes:1};
  fs.createReadStream=(path,...args)=>{
    const stream=createReadStream(path,...args);
    if(!path.startsWith(folder+'pending-'))return stream;
    return {async *[Symbol.asyncIterator](){
      mark('hash-open');hashing.resolve();
      await verified.promise;
      yield* stream;
    }};
  };
  syncBuiltinESMExports();
  function worker(id,tokens){
    return {signal:new AbortController().signal,waitIdle:async()=>{},async send(path,body){
      let value=[{id:0}];
      if(path==='/slots?prism=extent'){
        value=[{id:0,bytes:payload.length,cuts:[2],tokens:[4,5,6]}];
      }else if(path==='/apply-template')value={prompt:id};
      else if(path==='/tokenize'){
        if(id==='peer')rendered.resolve();
        if(id==='withdraw')withdrawing.resolve();
        value={tokens};
      }else if(path.endsWith('=save')){
        mark('save-open');writing.resolve();await saved.promise;
        await writeFile(join(folder,body.filename),payload);
        value={n_saved:3,n_written:payload.length,...forks};
      }else if(path.endsWith('=restore')){
        mark(id+'-restore');
        value={n_restored:3,n_read:payload.length,...forks};
      }else assert.equal(path,'/slots');
      return Object.assign([Buffer.from(JSON.stringify(value))],{statusCode:200});
    }};
  }
  await store.bind(worker('live',[4,5,6,9]));
  (await store.begin(parent,context(parent,'owner')))();
  await writing.promise;
  async function ask(name,body,owner,tokens){
    const lane=store.attach({args:[]});
    await lane.bind(worker(name,tokens));
    const settle=await lane.begin(body,context(body,owner));
    mark(name);
    assert.equal(typeof settle,'function');
  }
  const other=ask('peer',branch,'owner',[4,5,7]);
  await rendered.promise;
  const cancellation=new AbortController();
  const follower=store.attach({args:[]});
  await follower.bind(worker('withdraw',[4,5,7]));
  const subscription=follower.begin(branch,context(branch,'owner'),cancellation.signal);
  await withdrawing.promise;
  cancellation.abort();
  await assert.rejects(subscription,{name:'AbortError'});
  mark('withdrawn');
  await ask('outside',branch,'other',[4,5,7]);
  await ask('mismatch',branch,'owner',[4,7,8]);
  assert(!events.includes('peer'));
  const live=store.begin(branch,context(branch,'owner')).then(()=>{
    assert(events.includes('saved'));mark('live');
  });
  mark('saved');saved.resolve();
  await hashing.promise;
  await live;
  assert(!events.includes('peer-restore'));
  assert(!(await readdir(folder)).some(name=>name.endsWith('.json')));
  mark('proof-released');verified.resolve();
  await other;
  await store.close(false);
  assert.deepEqual(await readdir(folder),[]);
  // Concurrent durable publishers of a single verified history share
  // the actual write. Keep a third, different write open at the same time.
  fs.createReadStream=createReadStream;
  syncBuiltinESMExports();
  const next=await handoff({args:[],cwd:config.cwd},[],0,{run:async(name,f)=>f({
    placement(){},continuation(){}
  })},{});
  const spill=gate(),distinct=gate(),writes=[];
  async function publish(id,tokens){
    const lane=next.attach({args:[]});
    const host=worker(id,tokens);
    const emit=host.send;
    host.send=async(path,body)=>{
      if(path==='/slots?prism=extent')return Object.assign([Buffer.from(JSON.stringify(
        [{id:0,bytes:payload.length,cuts:[2],tokens}]))],{statusCode:200});
      if(!path.endsWith('=save'))return emit(path,body);
      writes.push(id);
      if(writes.length===2)distinct.resolve();
      await spill.promise;
      await writeFile(join(folder,body.filename),payload);
      return Object.assign([Buffer.from(JSON.stringify({n_saved:tokens.length,n_written:payload.length,...forks}))],{statusCode:200});
    };
    await lane.bind(host);
    (await lane.begin(parent,context(parent,'owner')))();
    return lane.park();
  }
  const jobs=[publish('a',[4,5,6]),publish('b',[4,5,6]),publish('c',[4,5,7])];
  await distinct.promise;
  spill.resolve();
  await Promise.all(jobs);
  assert.equal(writes.length,2);
  assert(writes.includes('c'));
  const receipts=(await readdir(folder)).filter(n=>n.endsWith('.json')).length;
  assert.equal(receipts,2);
  await next.close(false);
  assert.deepEqual(await readdir(folder),[]);
  console.log(JSON.stringify({events,publishers:jobs.length,writes:writes.length,receipts}));
}finally{
  saved.resolve();verified.resolve();
  fs.createReadStream=createReadStream;
  syncBuiltinESMExports();
  await rm(dir,{recursive:true,force:true});
}
