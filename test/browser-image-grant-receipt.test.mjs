import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verify} from '../tools/image-grant/verify.mjs';

test('the sealed image reader comparison covers both execution orders and the released arithmetic',async()=>{
  const dir='prism/image-grant';
  const expected=JSON.parse(readFileSync(dir+'/equivalence.json')).checkpoint.checkpointKappa;
  assert.equal(await verify(dir),expected);
});

test('full offline application timings determine whether the worker reaches Pages',async()=>{
  const {chat}=await import('../tools/image-grant/chat.mjs');
  const dir='prism/image-grant';
  const expected=JSON.parse(readFileSync(dir+'/browser.json')).checkpoint.checkpointKappa;
  assert.equal(await chat(dir),expected);
});
