import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {publicVerify} from '../tools/grid-sign/verify.mjs';
import {validate} from '../tools/visit-price/receipt.mjs';
import {check} from '../tools/qualify-flows.mjs';

test('the signed grid receipt requires the same graph and orientation program',()=>{
  const dir='prism/grid-sign';
  const read=k=>JSON.parse(readFileSync(dir+'/'+k+'.json'));
  assert.match(publicVerify(dir),/^blake3:[a-f0-9]{64}$/);
  const graph=read('graph');
  const node=id=>graph.steps.find(step=>step.id===id);
  node('frontier').payloadKappa=node('capacity').payloadKappa;
  assert.throws(()=>check(validate(graph),read('equivalence')));
  node('dispatch').requires.pop();
  assert.throws(()=>validate(graph));
});
