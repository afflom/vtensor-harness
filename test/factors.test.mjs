import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {projection,bank,lower} from '../native/factors/lower.mjs';
import {historical} from '../tools/factors/history.mjs';
import {compare,validate,validateHost,verify} from '../tools/factors/verify.mjs';
const read=key=>JSON.parse(readFileSync('prism/factors/'+key+'.json'));

test('a factor can cross only axes that cannot change its input',()=>{
  assert.deepEqual(bank.map(p=>p.shared),[['visible-key','head'],['head']]);
  assert.deepEqual(projection(['x','y'],[[],['y'],['x']]).map(p=>p.shared),[['x','y'],[],['y']]);
  assert.throws(()=>projection(['x','x'],[]));
  assert.throws(()=>projection(['x'],[['y']]));
  assert.throws(()=>projection(['x'],[['x','x']]));
  assert.throws(()=>lower('','',{}),/Unadmitted/);
  assert.throws(()=>historical(Buffer.alloc(0),read('lifecycle').wasmSha256),/Unknown/);
});
test('host, law, numerical outputs and both trial orders are independently bound',()=>{
  const data=read('contractions'),browser=read('lifecycle'),paired=read('paired');
  validate(data);
  for(const key of ['law','prior','body','domain','bank']){
    const other=structuredClone(data);
    other.browser.program[key]=null;
    assert.throws(()=>validate(other));
  }
  data.linux.cases[0].ns[0][0]=0;
  assert.throws(()=>validate(data));
  compare(paired,browser);
  assert.throws(()=>compare(paired.slice(1),browser));
  paired[0].scores[0][0]++;
  assert.throws(()=>compare(paired,browser));
});
test('delivered browser image and exact comparison image close the issued factor graph',async()=>{
  await verify('prism/factors',true);
});
test('index qualification binds the previous Linux provider, runner and complete numerical output',()=>{
  const report=read('index'),host=read('factor-host');
  validateHost(report,host);
  assert.throws(()=>validateHost({...report,prior:report.current},host));
  assert.throws(()=>validateHost(report,{runner:{...host.runner,before:host.runner.after}}));
  report.cases[0].scores=report.cases.at(-1).scores;
  assert.throws(()=>validateHost(report,host));
});
