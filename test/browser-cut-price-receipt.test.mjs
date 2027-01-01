import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {report} from '../tools/cut-price/report.mjs';
import {evaluate} from '../tools/cut-price/observe.mjs';
const dir='prism/cut-price';
const read=key=>JSON.parse(readFileSync(dir+'/'+key+'.json'));

test('rebuild the browser selection from verified dependencies and complete launches',async()=>{
  assert.equal((await report(dir))+'\n',readFileSync(dir+'/README.md','utf8'));
});
test('the same launch cannot witness independent clocks twice',()=>{
  const rows={generation:read('generation'),prefill:read('prefill')};
  rows.prefill[3]=rows.prefill[0];
  assert.throws(()=>evaluate(read('lifecycle'),rows),/Duplicate launch/);
});
