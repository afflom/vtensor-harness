// Exercise the actual lowered pool, including a temporary team's ownership,
// withdrawals and the join barrier. No wall-time assumptions.
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const {sequences}=await import(resolve(process.argv[2],'src/native/sequences.mjs'));
const {conversations}=await import(resolve(process.argv[2],'src/prism/conversation.mjs'));
const graph=conversations('weights');
const provider=()=>({signal:new AbortController().signal,async waitIdle(){}});
const events=[];
function request(pool,owner,units,signal=new AbortController().signal,cache=true){
  const context=graph({messages:[{role:'user',content:'input'}]},owner);
  return pool.acquire(signal,undefined,context,cache?{job:{units},key:context.head.key}:undefined);
}
async function settle(lease,outcome='ok'){
  const {scope}=lease.state;
  scope.step('open');scope.step('dispatch');
  await lease.finish(outcome);
  if(outcome==='ok')lease.committed();
  await lease.release();
}
for(const temporary of [false,true]){
  let opens=0,closes=0,parks=0;
  const pool=sequences(provider(),()=>{
    opens++;
    return {ready:Promise.resolve({...provider(),transfer:{park(){parks++;}}}),close(){closes++;}};
  });
  const primary=temporary&&await request(pool,'other',1);
  const first=await request(pool,'a',1);
  const writer=request(pool,'a',2);
  const withdraw=new AbortController();
  const cancelled=request(pool,'a',1,withdraw.signal);
  const read=request(pool,'a',1);
  const stranger=await request(pool,'different',1);
  const privateJob=await request(pool,'a',1,undefined,false);
  assert.equal(pool.queued,3);
  assert.notEqual(first.state,stranger.state);
  assert.notEqual(first.state,privateJob.state);
  await settle(stranger);await settle(privateJob);
  const before=opens;
  let joined=false;
  const barrier=pool.join().then(()=>joined=true);
  withdraw.abort();
  await assert.rejects(cancelled,{name:'AbortError'});
  await settle(first);
  const second=await read;
  assert.equal(second.state,first.state);
  assert.equal(pool.queued,1);
  await settle(second);
  const final=await writer;
  assert.equal(final.state,first.state);
  assert.equal(opens,before);
  assert(!joined);
  await settle(final);
  if(primary)await settle(primary);
  await barrier;
  assert.equal(parks,opens);assert.equal(closes,opens);
  assert.equal(pool.busy,false);
  events.push({temporary,opens,closes,parks});
}
// A late reader may not extend a closed wave and overtake unrelated work.
const pool=sequences(provider());
const start=await request(pool,'a',1);
const ready=request(pool,'a',1);
const peer=request(pool,'b',1);
await settle(start);
const later=request(pool,'a',1);
await settle(await ready);
await settle(await peer);
await settle(await later,'cancelled');
await pool.join();
assert(!pool.busy);
// A failed producer never transfers the peer lease, even with the same
// numerical coordinate. The waiter obtains a newly admitted worker.
for(const reason of ['cancelled','error']){
  let closed=0;
  const lanes=sequences(provider(),()=>({ready:Promise.resolve(provider()),close(){closed++;}}));
  const active=await request(lanes,'other',1);
  const failing=await request(lanes,'a',1);
  const follower=request(lanes,'a',1);
  assert.equal(lanes.queued,1);
  await settle(failing,reason);
  const next=await follower;
  assert.notEqual(next.state,failing.state);
  assert.equal(closed,1);
  await settle(next);
  await settle(active);
  await lanes.join();
  assert.equal(closed,2);
  assert.equal(lanes.fault.signal.aborted,false);
}
console.log(JSON.stringify(events));
