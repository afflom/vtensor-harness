import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {observeOperands} from '../src/prism/operand-residency.mjs';
import control from '../prism/row-prompt.json' with {type:'json'};
import direct from '../prism/semantic-trunk.json' with {type:'json'};
import factored from '../prism/factor-trunk.json' with {type:'json'};
import report from '../prism/resume-trial.json' with {type:'json'};

test('residency is sampled on the exact span at use, including after guest growth',()=>{
  const memory=new WebAssembly.Memory({initial:1});
  const seen=[],performed=[];
  const project=(...args)=>performed.push(args);
  const guest={memory,row_bytes:(_,width)=>width,project_into:project,project_ordered_into:project};
  const view=observeOperands(guest,x=>{seen.push([x.byteOffset,x.length,x[0]]);return x[0];});
  const args=[0,7,13,3,111,222];
  new Uint8Array(memory.buffer)[13]=3;
  view.api.project_into(...args);
  memory.grow(1);
  new Uint8Array(memory.buffer)[13]=0;
  view.api.project_ordered_into(...args);
  assert.deepEqual(performed,[args,args]);
  assert.deepEqual(seen,[[13,21,3],[13,21,0]]);
  const {observeMs,...stats}=view.stats();
  assert.ok(observeMs>=0);
  assert.deepEqual(stats,{calls:2,demandBytes:42,missingBytes:3,affectedCalls:1});
  for(const invalid of [NaN,undefined,22,-1,1.5]){
    const bad=observeOperands(guest,()=>invalid);
    assert.throws(()=>bad.api.project_into(...args),/observation/);
  }
  assert.throws(()=>view.api.project_into(0,7,memory.buffer.byteLength,1,0,0),RangeError);
  assert.equal(performed.length,2);
});

test('a new process consumes only the suffix after switching projection implementations',()=>{
  const {original,restored,prefix,suffix}=report;
  assert.equal(report.runtime,control.runtime);
  assert.equal(report.reference,control.reference);
  assert.equal(report.observer,kappa(readFileSync(new URL('../tools/operand-pages.cpp',import.meta.url))));
  assert.equal(original.wasm,direct.wasm);
  assert.equal(restored.wasm,factored.wasm);
  assert.notEqual(original.wasm,restored.wasm);
  assert.deepEqual(original.pin,restored.pin);
  const [prior,tail,next]=original.events,[resume,later,following]=restored.events;
  assert.equal(prior.key,original.pin.key);
  assert.equal(prior.position,prefix.length-1);
  assert.notEqual(prior.token,suffix[0]);
  assert.equal(tail.position,prefix.length+suffix.length-1);
  assert.equal(next.position,tail.position+1);
  assert.ok(prior.products>0&&prior.calls>0&&original.costs.writtenBytes>0);
  assert.equal(resume.name,'restore');
  assert.ok(restored.costs.readBytes>0);
  assert.equal(resume.products+resume.calls+resume.reads+resume.transportBytes+resume.prefixPositions,0);
  for(const [a,b] of [[prior,resume],[tail,later],[next,following]]){
    for(const key of ['position','key','token'])assert.equal(a[key],b[key]);
  }
  for(const [a,b] of [[tail,later],[next,following]]){
    for(const key of ['scores','words','products','prefixPositions','demandBytes'])
      assert.equal(a[key],b[key]);
    assert.ok(b.products>0&&b.words>0&&b.scores);
  }
  for(const row of [original,restored]){
    assert.equal(row.binding,control.binding);
    assert.equal(row.released,0);
    for(const event of row.events){
      assert.ok(event.live<=row.capacity);
      assert.ok(event.missingBytes>=0&&event.demandBytes>=event.missingBytes);
      assert.ok(event.affectedCalls<=event.calls);
      const attrs=row.attributes.find(a=>a['prism.resume.name']===event.name);
      assert.equal(attrs['vtensor.outcome'],'ok');
      for(const [k,v] of Object.entries(event))assert.equal(attrs['prism.resume.'+k],v);
    }
  }
});
