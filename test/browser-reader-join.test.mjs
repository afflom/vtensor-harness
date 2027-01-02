import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve,effects,specialize,lower} from '../tools/reader-join/lower.mjs';
import {schedule} from '../tools/reader-join/witness.mjs';

test('immutable routes commute, replacing a descriptor waits for every outstanding reader',()=>{
  const {start,replace}=resolve();
  assert.deepEqual(start,{wait:[],shared:['route'],independent:['activation','counter'],unused:['descriptor','operand']});
  assert.deepEqual(replace,{wait:['descriptor','operand'],shared:['route'],independent:['activation','counter'],unused:[]});
  const changed=structuredClone(effects);
  changed.setup.read.push('operand');
  const conflict=resolve(changed);
  assert.deepEqual(conflict.start.wait,['operand']);
  assert.throws(()=>specialize({},conflict));
  assert.throws(()=>lower('unrecognized program'));
});

test('Console difference partitions all leases across words and sign bits',()=>{
  const sites=Array.from({length:2*Uint32Array.BYTES_PER_ELEMENT*8+1},(_,i)=>'s'+i);
  const issue={read:sites.filter((_,i)=>i%3===0),write:sites.filter((_,i)=>i%3===1)};
  const setup={read:sites,write:[]};
  const borrow={read:[],write:sites};
  const {start,replace}=resolve({sites,issue,setup,borrow});
  assert.deepEqual(start.wait,issue.write);
  assert.deepEqual(start.shared,issue.read);
  assert.deepEqual(replace.wait,sites.filter(s=>!start.independent.includes(s)));
  assert.deepEqual(start.independent,replace.independent);
  assert.deepEqual(replace.shared,[]);
});

test('reject alias ambiguity, missing issuance and incomplete site declarations',()=>{
  for(const change of [p=>p.sites.pop(),p=>p.sites.push(p.sites[0]),p=>p.issue.write=[],
    p=>p.setup.read.push('activation'),p=>p.borrow.write.push('counter')]){
    const changed=structuredClone(effects);
    change(changed);
    assert.throws(()=>resolve(changed));
  }
});

test('group replacement count follows the complete observed route',()=>{
  const {groups,projections,publications}=schedule();
  assert(groups.every(g=>Number.isSafeInteger(g)&&g>0));
  assert.equal(groups.reduce((a,g)=>a+g-1,0),publications-projections);
  assert(groups.some(g=>g>1)&&groups.some(g=>g===1));
});

test('the installed Pages cache must contain the selected program and the complete application',async()=>{
  const {closure}=await import('../tools/platform/cache.mjs');
  const {paths}=await import('../tools/shell/compile.mjs');
  const {readFileSync}=await import('node:fs');
  const {createHash}=await import('node:crypto');
  const entries=paths(readFileSync('service-worker.js','utf8')).map(path=>[path,createHash('sha256')
    .update(readFileSync(path==='./'?'index.html':path)).digest('hex')]);
  const [,selected]=entries.find(([k])=>k.endsWith('.wasm'));
  assert.equal(closure(entries,selected).selected,selected);
  assert.throws(()=>closure(entries,'other'));
  assert.throws(()=>closure(entries.slice(1),selected));
  assert.throws(()=>closure([...entries,entries[0]],selected));
  const alternate=structuredClone(entries);
  alternate.find(([k])=>!k.endsWith('.wasm'))[1]=selected;
  assert.throws(()=>closure(alternate,selected));
});
