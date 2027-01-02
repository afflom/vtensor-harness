import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {activationGate} from '../src/prism/activation-gate.mjs';
import {installShell} from '../src/prism/shell.mjs';
import {realization} from '../prism/obligations/shell.mjs';

test('all disclosure and alias relations resolve through the generated program',()=>{
  const {choose}=realization();
  const flags=[false,true];
  for(const immutable of flags)for(const document of flags)
    for(const numerical of flags)for(const known of flags){
      const direct=immutable&&(document||numerical);
      assert.deepEqual(choose(immutable,document,numerical,known),[direct,!direct&&!known]);
    }
});
test('activation joins one registration and observes both terminal states even before binding',async()=>{
  for(const state of ['activated','redundant'])for(const late of [false,true]){
    const gate=activationGate();
    const worker=Object.assign(new EventTarget(),{state:late?state:'installing'});
    const registration=gate.bind({register:async()=>({installing:worker})});
    assert.equal(registration,gate.bind({}));
    const ready=gate.ready();
    await registration;
    worker.state=state;
    worker.dispatchEvent(new Event('statechange'));
    if(state==='activated')await ready;
    else await assert.rejects(ready,/could not install/);
  }
  for(const register of [async()=>({}),async()=>{throw Error('denied');}]){
    const gate=activationGate();
    gate.bind({register});
    await assert.rejects(gate.ready(),/could not install/);
  }
});

const base='https://example.org/app/';
const urls=[base,base+'alias',base+'direct'];
const image={path:'packed',integrity:'sha256-fixture'};
const plan={image,direct:[{path:'direct',integrity:'sha256-direct'}],
  records:[{size:3,names:[['./','text/html'],['alias','text/plain']]}]};
function host(data,fail){
  const writes=[],deleted=[];
  const cache={
    async addAll([r]){
      assert.equal(r.url,urls[2]);
      assert.equal(r.integrity,plan.direct[0].integrity);
      assert.equal(r.cache,'force-cache');
      if(fail==='direct')throw Error(fail);
    },
    async put(url,response){
      if(fail==='write'&&url===base)throw Error(fail);
      const text=await response.text();
      assert.equal(deleted.length,0);
      writes.push([url,response.headers.get('Content-Type'),text]);
    }
  };
  const storage={open:async name=>{assert.equal(name,'candidate');return cache;},delete:async name=>deleted.push(name)};
  const load=async r=>{
    assert.equal(r.url,base+image.path);
    assert.equal(r.integrity,image.integrity);
    return new Response(gzipSync(data));
  };
  return {writes,deleted,run:(paths=urls)=>installShell(plan,paths,'candidate',storage,load)};
}
test('one immutable stream can supply different MIME views of the same bytes',async()=>{
  const {run,writes,deleted}=host('abc');
  await run();
  assert.deepEqual(writes.sort(),[[base,'text/html','abc'],[base+'alias','text/plain','abc']]);
  assert.deepEqual(deleted,[]);
});
test('failed writes join all publishers before candidate retirement',async()=>{
  for(const [bytes,fail] of [['ab'],['abcd'],['abc','direct'],['abc','write']]){
    const {run,deleted,writes}=host(bytes,fail);
    await assert.rejects(run());
    assert.deepEqual(deleted,['candidate']);
    if(fail)assert(writes.some(([key])=>key===base+'alias'));
  }
  const {run,deleted}=host('abc');
  await assert.rejects(run([...urls,base+'extra']),/Incomplete/);
  await assert.rejects(run(urls.slice(0,-1)),/Unbound/);
  assert.deepEqual(deleted,[]);
});
