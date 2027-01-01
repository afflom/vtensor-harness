import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {publicVerify} from '../tools/visit-price/verify.mjs';
import {validate} from '../tools/visit-price/receipt.mjs';
import {check} from '../tools/qualify-flows.mjs';
import {evaluate,sensitivity,witness} from '../tools/visit-price/observe.mjs';
const dir='prism/cut-price';
const read=key=>JSON.parse(readFileSync(dir+'/'+key+'.json'));

test('reproduce the compiler witness and verify the issued public graph',()=>{
  const root='prism/visit-price';
  assert(publicVerify(root));
  assert(witness().length);
  const graph=JSON.parse(readFileSync(root+'/graph.json'));
  const receipt=JSON.parse(readFileSync(root+'/equivalence.json'));
  for(const mutate of [
    g=>g.measurements=[],g=>g.steps[0].text='x',g=>g.steps[1].requires=[],
    g=>g.steps[0].id='unknown',g=>g.steps[0].payloadKappa='raw'
  ]){
    const copy=structuredClone(graph);
    mutate(copy);
    assert.throws(()=>validate(copy));
  }
  graph.steps[0].payloadKappa=graph.steps[1].payloadKappa;
  assert.throws(()=>check(graph,receipt));
});
test('refuse duplicate launches and changed numerical evidence',()=>{
  const rows={generation:read('generation'),prefill:read('prefill')};
  rows.prefill[3]=rows.prefill[0];
  assert.throws(()=>evaluate(read('lifecycle'),rows),/Duplicate launch/);
  rows.prefill=read('prefill');
  rows.generation[0].scores=[];
  assert.throws(()=>evaluate(read('lifecycle'),rows));
});
test('one losing pair cannot disappear behind a slower control elsewhere',()=>{
  const run=(candidate,elapsedMs)=>({candidate,elapsedMs,readyMs:1,wallMs:elapsedMs+2});
  const records=[run(true,2),run(false,20),run(false,2),run(true,4)];
  const {fresh}=sensitivity({fresh:records});
  assert(fresh[0].every(r=>r.candidate>r.control));
  assert(fresh[1].every(r=>r.candidate<r.control));
  assert.throws(()=>sensitivity({fresh:records.toSorted((a,b)=>a.candidate-b.candidate)}));
});
