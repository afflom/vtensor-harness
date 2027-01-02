import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyHeld} from '../tools/volume-grant/held.mjs';
import {chat} from '../tools/volume-grant/chat.mjs';

const dir='prism/volume-grant';
const read=name=>JSON.parse(readFileSync(dir+'/'+name+'.json'));
test('the replay binds both physical layouts, the numerical oracle and real chat delivery',async()=>{
  assert.equal(await chat(dir),read('browser').checkpoint.checkpointKappa);
});
test('a stale projection cannot publish changed bytes, omit leaves or change its program',()=>{
  const owner=read('owner');
  for(const mutate of [
    record=>record.changed[0][0]={value:'A'},
    record=>record.removed[0].pop(),
    record=>record.initial[1][1]={error:'NotFoundError'},
    record=>record.reopened[0][1]={value:'c'},
    record=>record.module=record.worker
  ]){
    const record=read('held');
    mutate(record);
    assert.throws(()=>verifyHeld(record,owner));
  }
});

test('the backing-store comparison uses the identical released app for each launch',async()=>{
  const {host}=await import('../tools/volume-grant/host.mjs');
  assert.equal(await host(dir),read('host').checkpoint.checkpointKappa);
});
