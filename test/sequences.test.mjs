import test from 'node:test';
import assert from 'node:assert/strict';
import {capacity,quote,workingSet} from '../src/host/capacity.mjs';
import {sequences} from '../src/native/sequences.mjs';

test('sequence claims cover startup, ancestors and measured private workspace, excluding mapped weights',()=>{
  const table={'/proc/meminfo':'MemAvailable: 9 kB\n','/proc/self/cgroup':'0::/a/b\n',
    '/sys/fs/cgroup/a/memory.high':'8000','/sys/fs/cgroup/a/memory.current':'3000',
    '/sys/fs/cgroup/a/memory.stat':'file 0\nshmem 0\ninactive_file 0\nfile_dirty 0\nfile_writeback 0',
    '/sys/fs/cgroup/a/b/cpu.max':'300 100'};
  const budget=capacity(path=>{
    if(path in table)return table[path];
    throw Object.assign(Error(),{code:'ENOENT'});
  },8);
  assert.deepEqual(budget,{threads:3,bytes:5000});
  const root=()=>({live:1000,fixed:1000,quote:3000,minimum:1000}), held=new Set();
  // The minimum is inclusive. A positive but smaller graph grant stays queued.
  assert.equal(quote({...budget,bytes:3999},root,held),undefined);
  assert.equal(quote(budget,()=>({live:1000,quote:3000}),held),undefined);
  assert.equal(quote({...budget,bytes:4000},root,held).graph,1000);
  const claim=quote(budget,root,held);
  assert.deepEqual(claim,{bytes:3000,graph:2000});
  held.add(claim);
  assert.equal(quote(budget,root,held),undefined);
  claim.measure=()=>({live:2000,quote:3000});
  assert.deepEqual(quote(budget,root,held),{bytes:2000,graph:1000});
  assert.equal(quote({...budget,threads:2},root,held),undefined);
});

test('credit clean inactive files once per ancestor and never exceed host availability',()=>{
  const limits={
    '/proc/meminfo':'MemAvailable: 9 kB\n','/proc/self/cgroup':'0::/a/b\n',
    'a/memory.max':'12000','a/memory.current':'9000',
    'a/memory.stat':'file 8000\nshmem 3000\ninactive_file 6000\nfile_dirty 400\nfile_writeback 100',
    'a/b/memory.high':'9000','a/b/memory.max':'9500','a/b/memory.current':'9000',
    'a/b/memory.stat':'file 8500\nshmem 0\ninactive_file 8000\nfile_dirty 0\nfile_writeback 0'
  };
  function bytes(){
    return capacity(path=>{
      const key=path.replace('/sys/fs/cgroup/','');
      if(key in limits)return limits[key];
      throw Object.assign(Error(),{code:'ENOENT'});
    },8).bytes;
  }
  assert.equal(bytes(),7500);
  limits['a/b/memory.stat']=limits['a/b/memory.stat'].replace('inactive_file 8000','inactive_file 0');
  assert.equal(bytes(),0);
  limits['a/b/memory.current']='0';
  limits['a/memory.current']='0';
  assert.equal(bytes(),9000);
  limits['a/b/memory.high']='max';
  assert.equal(bytes(),9*1024);
  limits['a/b/memory.stat']='file 7000';
  assert.throws(bytes,/cgroup evidence/);
});

test('independent work settles before a blocked sequence and cancellation reclaims only its own lease',async()=>{
  let closed=0;
  const primary={id:'main'},child={id:'short'};
  let available=true;
  const pool=sequences(primary,()=>{
    if(!available)return;
    available=false;
    return {ready:Promise.resolve(child),async close(){closed++;}};
  });
  const signal=new AbortController().signal;
  const first=await pool.acquire(signal,'input');
  const duplicate=pool.acquire(signal,'input');
  const second=await pool.acquire(signal);
  assert.notEqual(first.state.scope,second.state.scope);
  assert.equal(second.state.backend,child);
  assert.equal(pool.queued,1);
  assert.equal(pool.status().sequences.length,2);
  const cancel=new AbortController();
  const waiting=pool.acquire(cancel.signal);
  cancel.abort();
  await assert.rejects(waiting,{name:'AbortError'});
  await second.release();
  assert.equal(closed,1);
  assert.equal(pool.busy,true);
  await first.release();
  const next=await duplicate;
  assert.equal(next.state.backend,primary);
  await next.release();
  await pool.join();
  assert.equal(pool.busy,false);
});

test('failed startup releases its capacity without cancelling the owner',async()=>{
  let held=false;
  const pool=sequences({},()=>{held=true;return {
    ready:Promise.reject(Error('failed admission')),async close(){held=false;}};});
  const signal=new AbortController().signal;
  const first=await pool.acquire(signal);
  await assert.rejects(pool.acquire(signal),/failed admission/);
  assert.equal(held,false);
  assert.equal(pool.fault.signal.aborted,false);
  assert.equal(pool.status().sequences.length,1);
  await first.release();
});

import {shareDemand} from '../src/native/demand.mjs';

test('equivalent live demand survives leader cancellation without granting another authority a join',async()=>{
  const tasks=[],contents=[];
  let joins=0;
  const run=shareDemand(async(body,signal,stream)=>{
    const latch=Promise.withResolvers();
    tasks.push({latch,signal,stream});
    await latch.promise;
    stream.chunk({choices:['answer']});
    await stream.flush();
    stream.confirm();
  },()=>joins++);
  const primary=new AbortController(),secondary=new AbortController();
  const request={temperature:0,messages:[{role:'user',content:'X'}]};
  const subscriber={chunk:x=>contents.push(x.choices[0]),flush(){},confirm(){}};
  const a=run(request,primary.signal,subscriber,'same');
  const b=run(structuredClone(request),secondary.signal,subscriber,'same');
  const c=run(request,secondary.signal,subscriber,'other');
  const d=run({...request,temperature:1},secondary.signal,subscriber,'same');
  const e=run({...request,tools:[{}]},secondary.signal,subscriber,'same');
  assert.equal(tasks.length,4);
  assert.equal(joins,1);
  primary.abort();
  await assert.rejects(a,{name:'AbortError'});
  assert.equal(tasks[0].signal.aborted,false);
  for(const t of tasks)t.latch.resolve();
  await Promise.all([b,c,d,e]);
  assert.deepEqual(contents,Array(tasks.length).fill('answer'));
});

test('the first output seals a demand, and releasing the last reader aborts only its own evaluation',async()=>{
  const calls=[];
  const run=shareDemand(async(body,signal,stream)=>{
    calls.push(signal);
    stream.chunk({choices:[{}]});
    await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
  },()=>assert.fail());
  const x=new AbortController(),y=new AbortController();
  const a=run({temperature:0},x.signal,{chunk(){}},'u');
  const b=run({temperature:0},y.signal,{chunk(){}},'u');
  assert.equal(calls.length,2);
  x.abort();
  await assert.rejects(a,{name:'AbortError'});
  assert.ok(calls[0].aborted&&!calls[1].aborted);
  y.abort();
  await assert.rejects(b,{name:'AbortError'});
  assert.ok(calls[1].aborted);
});

test('a progress boundary reconsiders capacity while the original owner remains active',async()=>{
  let available=false,closed=false;
  const pool=sequences({},()=>available?{ready:Promise.resolve({}),close(){closed=true;}}:undefined);
  const signal=new AbortController().signal;
  const long=await pool.acquire(signal);
  const next=pool.acquire(signal);
  assert.equal(pool.queued,1);
  available=true;
  pool.progress(long.state,{total:7,cache:0,processed:1});
  const short=await next;
  assert.equal(pool.status().sequences.length,2);
  await short.release();
  assert.ok(closed&&pool.busy);
  await long.release();
});

test('the worker quote charges each anonymous page once and tracks swapped demand separately',()=>{
  const pages=(name,size,resident,swap)=>[
    'a000-b000 rw-p 00000000 00:00 0   '+name,'Size: '+size+' kB',
    'Anonymous: '+resident+' kB','Swap: '+swap+' kB'
  ].join('\n');
  const report=[pages('[heap]',40,8,4),pages('[anon:prism-workspace]',64,24,8),
    pages('model',128,0,0),pages('[anon:prism-workspace]',32,8,0)].join('\n');
  const sample=workingSet(report,96*1024,8*1024);
  assert.equal(sample.live,40*1024);
  assert.equal(sample.fixed,12*1024);
  assert.equal(sample.quote,108*1024);
  assert.equal(sample.quote-sample.live,68*1024);
  assert.equal(sample.backing,8*1024);
  const admit=k=>quote({threads:2,bytes:k*1024},()=>sample,new Set());
  assert.equal(admit(87),undefined);
  assert.deepEqual(admit(88),{bytes:20*1024,graph:8*1024});
  assert.throws(()=>workingSet('',100,20));
});

test('late prefill consumers inherit only the latest progress, never a partial result',async()=>{
  const pending=[],late=[],done=Promise.withResolvers();
  let shared=0;
  const dispatch=shareDemand(async (body,signal,stream)=>{
    pending.push(stream);
    await done.promise;
    stream.confirm();
  },()=>shared++);
  const signal=new AbortController().signal;
  const reader={chunk(){},confirm(){}};
  const start=client=>dispatch({temperature:0},signal,client,'owner');
  const first=start(reader);
  const report=processed=>({prompt_progress:{total:40,cache:0,processed},
    choices:[{index:0,finish_reason:null,delta:{role:'assistant',content:null}}]});
  pending[0].chunk(report(0));
  pending[0].chunk(report(29));
  const second=start({...reader,chunk:f=>late.push(f)});
  assert.deepEqual(late,[report(29)]);
  const output=report(40);
  output.choices[0].delta.reasoning_content='partial';
  pending[0].chunk(output);
  const third=start(reader);
  assert.equal(pending.length,2);
  assert.equal(shared,1);
  assert.deepEqual(late,[report(29),output]);
  done.resolve();
  await Promise.all([first,second,third]);
});

test('unverified sampler programs never borrow a greedy sequence',async()=>{
  const gate=Promise.withResolvers(),signal=new AbortController().signal;
  const run=shareDemand(()=>gate.promise,()=>assert.fail('joined unverified demand'));
  const tasks=[];
  for(const change of [{samplers:['top_k']},{dynatemp_range:1},{mirostat:1},{unknown:true}]){
    const request={temperature:0,...change};
    tasks.push(run(request,signal,{},'a'),run(request,signal,{},'a'));
  }
  gate.resolve();
  await Promise.all(tasks);
});

test('a cancelled subscriber cannot leave a live peer waiting on its transport',async()=>{
  const gate=Promise.withResolvers(),blocked=Promise.withResolvers();
  const run=shareDemand(async(body,signal,stream)=>{
    await gate.promise;
    await stream.flush();
    signal.throwIfAborted();
    stream.chunk({choices:[{delta:{content:'done'}}]});
  },()=>{});
  const slow=new AbortController(),other=new AbortController();
  const a=run({temperature:0},slow.signal,{flush(){blocked.resolve();return new Promise(()=>{});}},'a');
  let value;
  const b=run({temperature:0},other.signal,{flush(){},chunk(f){value=f.choices[0].delta.content;}},'a');
  gate.resolve();
  await blocked.promise;
  slow.abort();
  await assert.rejects(a,{name:'AbortError'});
  await b;
  assert.equal(value,'done');
});

test('generation settlement can release capacity without a visible delta or another input',async()=>{
  const graphs=new EventTarget(),signal=new AbortController().signal;
  let quotes=0,available=false;
  const pool=sequences({graphs},()=>{
    quotes++;
    if(available)return {ready:Promise.resolve({}),close(){}};
  });
  const active=await pool.acquire(signal);
  pool.progress(active.state,{total:5,processed:5,cache:0});
  const waiting=pool.acquire(signal);
  graphs.dispatchEvent(new Event('complete'));
  assert.equal(pool.queued,1);
  available=true;
  graphs.dispatchEvent(new Event('complete'));
  assert.equal(pool.queued,0);
  const peer=await waiting;
  assert.equal(pool.status().sequences.length,2);
  assert.equal(quotes,3);
  graphs.dispatchEvent(new Event('complete'));
  assert.equal(quotes,3);
  await peer.release();
  await active.release();
  await pool.join();
});

test('a retiring worker joins an exact successor while unrelated demands still progress',async()=>{
  const parked=Promise.withResolvers(),commit=Promise.withResolvers();
  let closed=0;
  const child={transfer:{park(){parked.resolve();return commit.promise;}}};
  const pool=sequences({},()=>({ready:Promise.resolve(child),close(){closed++;}}));
  const signal=new AbortController().signal;
  const primary=await pool.acquire(signal);
  const history={messages:[{}],head:{key:'verified'}};
  const previous=await pool.acquire(signal,undefined,history);
  previous.publishing();
  const retiring=previous.release();
  await parked.promise;
  const successor=pool.acquire(signal,undefined,{messages:[{},{}],ancestor:()=>history.head.key});
  assert.equal(pool.queued,1);
  const other=await pool.acquire(signal,undefined,{messages:[{},{}],ancestor:()=> 'other'});
  assert.equal(pool.queued,1);
  assert.equal(closed,0);
  commit.resolve();
  await retiring;
  const next=await successor;
  assert.equal(closed,1);
  await Promise.all([next.release(),other.release(),primary.release()]);
  await pool.join();
});

test('graph work remains visible during an unfinished batch and does not cross lease boundaries',async()=>{
  const graphs=new EventTarget(),signal=new AbortController().signal;
  const pool=sequences({graphs});
  const lease=await pool.acquire(signal);
  const batch={total:8551,processed:0,cache:0};
  pool.progress(lease.state,batch);
  const detail={work:{dense:22,tail:5},synchronization:5,compiled:4,reused:3};
  graphs.dispatchEvent(new CustomEvent('complete',{detail}));
  graphs.dispatchEvent(new CustomEvent('complete',{detail}));
  const {progress,sequences:[{computation}]}=pool.status();
  assert.deepEqual(progress,batch);
  assert.equal(computation.graphs,2);
  assert.equal(computation.operatorNs,44);
  assert.equal(computation.waitNs,10);
  assert.equal(computation.compiled,8);
  assert.equal(computation.reused,6);
  assert.ok(computation.quietMs<=computation.elapsedMs);
  await lease.release();
  graphs.dispatchEvent(new CustomEvent('complete',{detail}));
  const fresh=await pool.acquire(signal);
  assert.equal(pool.status().sequences[0].computation.graphs,0);
  await fresh.release();
});

test('live process activity advances before the first graph without charging repeated observations',async()=>{
  const {workerActivity,activityLease}=await import('../src/host/llama-server.mjs');
  // Linux proc_pid_stat comm may contain delimiters.
  const read=(ticks,bytes)=>workerActivity('123 (worker ) name) R 1 2 3 4 5 6 7 8 9 10 '+ticks+' 12',
    'read_bytes: '+bytes+'\nwrite_bytes: 101\n');
  assert.deepEqual(read(11,100),{userTicks:11,systemTicks:12,majorFaults:9,readBytes:100,writtenBytes:101});
  assert.throws(()=>workerActivity('', ''));
  let current=read(11,100);
  const receipts=[];
  const pool=sequences({activity:()=>activityLease(()=>current,delta=>receipts.push(delta))});
  const signal=new AbortController().signal;
  const lease=await pool.acquire(signal);
  pool.progress(lease.state,{total:512,cache:0,processed:0});
  current=read(15,1000);
  for(const {sequences:[{progress,computation}]} of [pool.status(),pool.status()]){
    assert.equal(progress.processed,0);
    assert.equal(computation.graphs,0);
    assert.equal(computation.activity.userTicks,4);
    assert.equal(computation.activity.readBytes,900);
  }
  current=read(17,1010);
  await lease.release();
  assert.equal(receipts.reduce((sum,d)=>sum+d.userTicks,0),6);
  assert.equal(receipts.reduce((sum,d)=>sum+d.readBytes,0),910);
  const next=await pool.acquire(signal);
  assert.equal(pool.status().sequences[0].computation.activity.userTicks,0);
  await next.release();
});
