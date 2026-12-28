import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import root from '../prism/fixed-root.json' with {type:'json'};
import record from '../prism/fixed.json' with {type:'json'};
import before from '../prism/resume-trial.json' with {type:'json'};
import after from '../prism/fixed-trial.json' with {type:'json'};
import fresh from '../prism/fixed-fresh.json' with {type:'json'};
import comparison from '../prism/fixed-comparison.json' with {type:'json'};

const headers=record.shards.reduce((n,s)=>n+s.header,0);
const indexBytes=readFileSync(new URL('../prism/fixed.bin',import.meta.url)).length;
function opening(stats){
  assert.equal(stats.transportBytes,headers);
  assert.equal(stats.fixedBytes,headers);
  assert.equal(stats.indexBytes,indexBytes);
  assert.equal(stats.reads,record.shards.length);
  assert.equal(stats.authenticationBytes+stats.requestedBytes+stats.verifiedLeaves,0);
}
function balance(c){
  assert.equal(c.transportBytes,c.headerBytes+c.requestedBytes+c.authenticationBytes);
  assert.equal(c.transportBytes,c.fixedBytes+c.fixedHitBytes+c.verifiedLeafBytes+c.reuseProofBytes);
}

test('independent prefix and restored suffix executions agree across the new proof partition',()=>{
  assert.equal(after.fixed,root.fixed);
  for(const key of ['runtime','reference','prefix','suffix','observer'])assert.deepEqual(after[key],before[key]);
  for(const key of ['original','restored']){
    const a=before[key],b=after[key];
    assert.deepEqual(a.pin,b.pin);
    assert.equal(a.binding,b.binding);
    assert.equal(a.wasm,b.wasm);
    opening(b.opening);
    let total=b.opening.transportBytes+b.opening.indexBytes;
    let control=a.opening.transportBytes;
    assert.equal(a.events.length,b.events.length);
    for(const [i,event] of b.events.entries()){
      const prior=a.events[i];
      for(const k of ['key','position','name','scores','token','words','products','calls','demandBytes'])
        assert.equal(event[k],prior[k],k);
      assert.equal(event.requestedBytes,prior.transportBytes);
      assert.equal(event.transportBytes,event.requestedBytes+event.authenticationBytes);
      const attrs=b.attributes.find(x=>x['prism.resume.name']===event.name);
      for(const [name,v] of Object.entries(event))assert.equal(attrs['prism.resume.'+name],v);
      total+=event.transportBytes;
      control+=prior.transportBytes;
    }
    assert.ok(total<control);
    assert.equal(b.released,0);
  }
  const [restored]=after.restored.events;
  assert.equal(restored.name,'restore');
  assert.equal(restored.products+restored.transportBytes+restored.fixedBytes,0);
});

test('the first stream pays exactly for observed proof edges, the second consumes resident operands',()=>{
  opening(fresh.opening);
  balance(fresh.checkpoint);
  assert.equal(fresh.released,0);
  assert.equal(fresh.openAttributes['vtensor.outcome'],'ok');
  for(const [k,v] of Object.entries(fresh.opening))assert.equal(fresh.openAttributes['prism.checkpoint.'+k],v);
  const [first,again]=fresh.samples;
  assert.deepEqual(first.prompt,again.prompt);
  for(const [i,b] of first.boundaries.entries()){
    const next=again.boundaries[i];
    assert.equal(b.transportBytes,b.bytes+b.authenticationBytes);
    assert.ok(b.fixedBytes>0&&b.verifiedLeafBytes>0&&b.authenticationBytes>0);
    assert.equal(next.transportBytes+next.fixedBytes+next.verifiedLeafBytes+next.hits,0);
    for(const k of ['products','token','scores','successor','words'])assert.equal(b[k],next[k]);
  }
});

test('isolated processes bind identical numerical work in both execution orders',()=>{
  const {trials}=comparison;
  for(const k of ['runtime','provider','reference','binding'])assert.equal(comparison[k],fresh[k]);
  assert.deepEqual(comparison.prompt,fresh.samples[0].prompt);
  for(const [i,outcome] of comparison.outcomes.entries()){
    for(const [k,v] of Object.entries(outcome))assert.equal(fresh.samples[0].boundaries[i][k],v);
  }
  assert.deepEqual(trials.map(t=>t.variant),['aggregate','indexed','indexed','aggregate']);
  for(const trial of trials){
    const c=trial.checkpoint;
    assert.equal(c.requestedBytes,fresh.checkpoint.requestedBytes);
    if(trial.variant==='indexed'){
      balance(c);
      assert.equal(c.transportBytes,fresh.checkpoint.transportBytes);
      assert.equal(c.indexBytes,indexBytes);
      for(const [path,value] of Object.entries(trial.sources))
        assert.equal(kappa(readFileSync(new URL('../'+path,import.meta.url))),value);
    }else{
      assert.equal(c.transportBytes,c.requestedBytes+c.headerBytes+c.fixedBytes);
      assert.ok(c.transportBytes>fresh.checkpoint.transportBytes+indexBytes);
    }
  }
});
