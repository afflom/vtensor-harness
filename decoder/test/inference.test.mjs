import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
// These observations were collected by the preceding executable.
import rowRuntime from '../prism/row-runtime.json' with {type:'json'};
const runtime=identity(rowRuntime);
import control from '../prism/row-prompt.json' with {type:'json'};
import steady from '../prism/inference-trial.json' with {type:'json'};
import pressure from '../prism/inference-pressure.json' with {type:'json'};

const results=s=>s.boundaries.map(({name,position,token,scores,words,successor,products})=>
  ({name,position,token,scores,words,successor,products}));
const sum=(items,k)=>items.reduce((n,item)=>n+item[k],0);
const bytes=s=>sum(s.boundaries,'transportBytes');

test('independent inference clients consume the same authenticated operands without replaying a prior result',()=>{
  const known=new Map([[identity(control.prompt),results(control.samples.find(s=>s.prefix))]]);
  for(const report of [steady,pressure]){
    assert.equal(report.binding,control.binding);
    assert.equal(report.runtime,runtime);
    assert.equal(report.receipt,identity(control));
    assert.equal(report.reference,control.reference);
    assert.equal(report.authority,steady.authority);
    assert.equal(report.provider,steady.provider);
    assert.equal(report.released,0);
    const all=report.samples.flatMap(s=>s.boundaries);
    for(const s of report.samples){
      assert.equal(s.clients,0);
      assert.equal(s.causalBytes,0);
      const key=identity(s.prompt);
      if(known.has(key))assert.deepEqual(results(s),known.get(key));
      else known.set(key,results(s));
      assert.deepEqual(s.boundaries.map(b=>b.position),[s.prompt.length-1,s.prompt.length]);
      assert.equal(s.boundaries[0].prefixPositions,s.prompt.length-1);
    }
    const spans=report.attributes.slice();
    for(const b of all){
      assert.ok(b.products>0&&b.hits===0);
      assert.ok(b.resident<=b.live&&b.live<=b.grant&&b.grant<=report.capacity);
      assert.equal(b.transportBytes,b.bytes);
      const i=spans.findIndex(a=>a['prism.inference.successor']===b.successor&&a['prism.inference.ms']===b.ms);
      assert.ok(i>=0);
      const [attrs]=spans.splice(i,1);
      assert.equal(attrs['vtensor.outcome'],'ok');
      assert.equal(attrs['prism.inference.binding'],report.binding);
      for(const key of ['products','hits','transportBytes','avoidedBytes','verifiedLeafBytes','reuseProofBytes'])
        assert.equal(attrs['prism.inference.'+key],b[key]);
    }
    assert.equal(spans.length,0);
    for(const key of ['reads','bytes','products','avoidedBytes'])assert.equal(sum(all,key),report.rows[key]);
    for(const key of ['verifiedLeafBytes','verifiedLeaves','reuseProofBytes'])
      assert.equal(sum(all,key),report.checkpoint[key]);
    assert.equal(report.checkpoint.requestedBytes,report.rows.bytes);
    assert.equal(report.rows.stagedBytes,0);
  }
});

test('the reversed prompt order measures cold and unfamiliar requests and working-set pressure',()=>{
  const [first,repeat,newInput,again,back]=steady.samples;
  assert.notDeepEqual(first.prompt,newInput.prompt);
  for(const [original,other] of [[first,repeat],[first,back],[newInput,again]]){
    assert.deepEqual(other.prompt,original.prompt);
    assert.equal(bytes(other),0);
  }
  const [secondCold,firstWarm,third,returning]=pressure.samples;
  assert.deepEqual(first.prompt,firstWarm.prompt);
  assert.deepEqual(newInput.prompt,secondCold.prompt);
  assert.deepEqual(returning.prompt,secondCold.prompt);
  assert.notDeepEqual(third.prompt,first.prompt);
  assert.notDeepEqual(third.prompt,newInput.prompt);
  for(const [cold,warm] of [[first,firstWarm],[secondCold,newInput]]){
    assert.ok(bytes(warm)>0&&bytes(warm)<bytes(cold));
    assert.deepEqual(results(cold),results(warm));
  }
  assert.ok(pressure.rows.directBytes>pressure.rows.linearBytes);
  assert.ok(pressure.rows.poolDecisions>0&&pressure.rows.poolRetiredBytes>0);
});
