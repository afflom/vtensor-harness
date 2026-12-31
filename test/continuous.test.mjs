import test from 'node:test';
import assert from 'node:assert/strict';
import {dictionary} from '../native/continuous/model.mjs';
import {compileDictionary} from '../native/continuous/dictionary.mjs';
import {bindings} from '../tools/continuous/views.mjs';
import {verifyExtents} from '../tools/continuous/browser.mjs';
import {viewAddress} from '../src/prism/transport.mjs';
import {verify,coordinates} from '../tools/continuous/verify.mjs';
import catalog from '../prism/experts.json' with {type:'json'};
import layout from '../prism/tensor-layout.json' with {type:'json'};
import manifest from '../prism/qwen.json' with {type:'json'};
import graph from '../prism/harness-model.json' with {type:'json'};
import {identity} from '../src/prism/intent.mjs';

const {root,shards}=manifest;
const {paging}=graph.facets.desiredState.execution;
const {units}=dictionary;
const params={root,shards,layout,catalog,units,paging};

test('all admitted ordinal bindings reproduce the independent binary catalog and ordered selection',()=>{
  assert.equal(coordinates().coordinates,dictionary.coordinates);
  for(const {name,index,leaf,consumers} of dictionary.entries()){
    const selected=[units-1,0,units-1];
    const group=dictionary.selection(name,selected);
    assert.equal(group.length,consumers);
    assert.deepEqual(group[index].addresses,selected.map(leaf));
    assert.equal(group[index].item,dictionary.lookup(name));
    for(const n of [-1,units,NaN,0.5])assert.throws(()=>leaf(n));
  }
});

test('binding rejects changed bytes, missing consumers and overlapping extents',()=>{
  assert.throws(()=>compileDictionary({...params,units:units+1}));
  assert.throws(()=>compileDictionary({...params,shards:[...shards].reverse()}));
  for(const corrupt of [
    entries=>entries.pop(),
    entries=>{entries[1].start=entries[0].start;},
    entries=>{entries[0].leaves=entries[0].leaves.slice(4);},
    entries=>{entries[1].name=entries[0].name;}
  ]){
    const changed=structuredClone(catalog);
    corrupt(changed.shards.find(s=>s.entries.length>1).entries);
    assert.throws(()=>compileDictionary({...params,catalog:changed}));
    assert.throws(()=>compileDictionary({...params,catalog:changed,paging:{...paging,catalog:identity(changed)}}));
  }
});

test('transport commitments survive retirement only inside their own generation and coordinate',()=>{
  const first=dictionary.entries().next().value;
  const {stride,start,name}=first;
  const span={...first,end:start+stride*units,kind:'expert'};
  const {metrics,resolve}=bindings();
  const get=(s=span,n=name,o=start)=>resolve(s,n,o,stride,span.kind);
  const frame=get();
  assert.equal(frame.view,viewAddress(first.leaf(0),name,start,stride,span.kind));
  assert.equal(get(),frame);
  assert.notEqual(get({...span}),frame);
  assert.notEqual(get(span,name+'-moved').view,frame.view);
  assert.notEqual(get(span,name,start+stride).view,frame.view);
  assert.deepEqual(metrics,{viewDerivations:4,viewReuses:1});
  assert.throws(()=>get(span,name,span.end));
  assert.throws(()=>get(span,name,start+1));
  assert.throws(()=>resolve(span,name,start,stride,'other'));
});

test('an address cannot certify an incomplete or cancelled browser snapshot',async()=>{
  const expected={root,count:units,catalog:paging.catalog};
  const blobs=shards.map(()=>new Blob());
  await assert.rejects(verifyExtents(blobs,catalog,expected),/extent/);
  await assert.rejects(verifyExtents(blobs,catalog,expected,AbortSignal.abort()),{name:'AbortError'});
  await assert.rejects(verifyExtents(blobs,catalog,{...expected,count:units+1}),/dictionary/);
});

test('the two host realizations and their execution receipts close at Console',async()=>{
  await verify('prism/continuous');
});

import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {proveBarrier} from '../tools/continuous/barrier.mjs';

test('all diagnostic and control arrival orders join at the installed layout',t=>{
  const tmp=mkdtempSync(join(tmpdir(),'prism-ready-'));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const tree=join(tmp,'tree');
  execFileSync(process.execPath,['tools/continuous/materialize.mjs',tree]);
  const host=readFileSync(join(tree,'src/host/llama-server.mjs'),'utf8');
  const {checks}=JSON.parse(readFileSync('prism/continuous/numerical.json'));
  assert.deepEqual(proveBarrier(host),checks.barrier);
  assert.throws(()=>proveBarrier(host.replace('!reported&&started&&','!reported&&')));
});

import {check} from '../tools/qualify-flows.mjs';
import {paired,compare} from '../tools/continuous/compare.mjs';
import {plan as browserPlan,variants} from '../tools/continuous/browser-pair.mjs';

test('Linux measurements require both execution orders and unchanged answers',async()=>{
  const {samples,receipt}=JSON.parse(readFileSync('prism/continuous/paired.json'));
  check(await paired(samples),receipt);
  assert.throws(()=>compare(samples.toReversed().slice(1)));
  const changed=structuredClone(samples);
  changed[0].isolated[0].output=changed[0].isolated[1].output;
  assert.throws(()=>compare(changed));
});

test('identical WASM must not conflate distinct browser host bindings',async()=>{
  const {rows,receipt}=JSON.parse(readFileSync('prism/continuous/browser-pair.json'));
  const hosts=await variants();
  check(await browserPlan(rows,hosts),receipt);
  await assert.rejects(browserPlan(rows,hosts.toReversed()));
});
