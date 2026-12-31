// Check the lowered, asynchronous pool at explicit proof and commit barriers.
import {resolve} from 'node:path';
import {Readable} from 'node:stream';
import assert from 'node:assert/strict';
const load=name=>import(resolve(process.argv[2],'src/'+name+'.mjs'));
const {sequences}=await load('native/sequences');
const {projectInput}=await load('native/handoff');
const {conversations}=await load('prism/conversation');
const graph=conversations('weights');
const user=content=>({role:'user',content});
const source=[user('a')];
const branch=id=>[...source,{role:'assistant',content:'b'},user(id)];
const sdk={run:(_,task)=>task({dependency(){}})};
const controller=()=>new AbortController();
const backend=()=>({signal:controller().signal,async waitIdle(){}});
const counts={};
let barrier=Promise.withResolvers();
const host={...backend(),async send(path,body,signal){
  signal.throwIfAborted();
  const template=path==='/apply-template';
  const id=template?body.messages.at(-1).content:body.content;
  if(template)counts[id]=(counts[id]??0)+1;
  else assert.equal(path,'/tokenize');
  if(id==='a')await barrier.promise;
  const tokens={a:[1,2],match:[1,2,3],second:[1,2,4],changed:[1,4,3],invalid:[-1],cancel:[1,2,5]};
  const data=template?{prompt:id}:{tokens:tokens[id]};
  return Object.assign(Readable.from([Buffer.from(JSON.stringify(data))]),{statusCode:200});
}};
const pool=sequences(host,()=>({ready:Promise.resolve(backend()),close(){}}));
const evidence=[];
const comparisons=Promise.withResolvers();
function ask(messages,{owner='author',control=controller(),units=1,tools,cache=true}={}){
  const {signal}=control;
  const body={messages,tools};
  const context=graph(body,owner);
  const row={key:context.head.key,job:{units},signal,
    project:projectInput(host,body,context,signal,sdk),
    observe(n){
      evidence.push([messages.at(-1).content,n]);
      if(evidence.length===3)comparisons.resolve();
    }};
  return pool.acquire(signal,undefined,context,cache?row:undefined);
}
async function settle(lease,outcome='ok'){
  lease.state.scope.step('open');lease.state.scope.step('dispatch');
  await lease.finish(outcome);
  if(outcome==='ok')lease.committed();
  await lease.release();
}
const origin=await ask(source);
const first=ask(branch('match'));
const second=ask(branch('second'),{units:2});
const mismatch=ask(branch('changed'));
const invalid=assert.rejects(ask(branch('invalid')));
const control=controller();
const cancel=ask(branch('cancel'),{control});
control.abort();
await assert.rejects(cancel,{name:'AbortError'});
for(const options of [{owner:'other'},{tools:[{type:'function',function:{name:'f'}}]},{cache:false}]){
  await settle(await ask(branch('outside'),options));
}
await settle(await ask([user('unrelated')]));
assert.equal(pool.queued,4);
barrier.resolve();
await Promise.all([comparisons.promise,invalid]);
await settle(await mismatch);
assert.equal(pool.queued,2);
assert.deepEqual(evidence.sort(),[['changed',0],['match',2],['second',2]]);
assert.deepEqual(counts,{a:1,match:1,second:1,changed:1,invalid:1,cancel:1});
await settle(origin);
const [left,right]=await Promise.all([first,second]);
assert.equal(left.state,origin.state);
assert.notEqual(left.state,right.state);
await Promise.all([settle(left),settle(right)]);
const writer=await ask(source,{units:2});
await settle(await ask(branch('writer')));
await settle(writer);
assert.equal(counts.writer,undefined);
await pool.join();
assert.equal(pool.queued,0);
const completed={counts:{...counts},evidence:[...evidence]};
// An abandoned proof must not acquire a worker, publish a result or
// affect a replacement consumer after the old physical lease closes.
barrier=Promise.withResolvers();
const lost=controller();
const producer=await ask(source,{control:lost});
const dependent=ask(branch('match'));
assert.equal(pool.queued,1);
lost.abort();
await settle(producer,'cancelled');
const fresh=await dependent;
assert.equal(fresh.state,producer.state);
assert.equal(pool.queued,0);
barrier.resolve();
await settle(fresh);
await pool.join();
await new Promise(done=>setImmediate(done));
assert.deepEqual(evidence,completed.evidence);
assert.equal(counts.a,completed.counts.a+1);
assert.equal(counts.match,completed.counts.match+1);
console.log(JSON.stringify({...completed,withdrawn:true}));
