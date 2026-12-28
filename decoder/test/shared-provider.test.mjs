import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identity,capabilityGuest,missing} from '../src/prism/intent.mjs';
import {arithmetic} from '../src/prism/decoders.mjs';
import {encodedArithmetic} from '../src/prism/contractions.mjs';
import {rowImplementation} from '../src/prism/rows.mjs';
// These observations were collected by the preceding executable.
import rowRuntime from '../prism/row-runtime.json' with {type:'json'};
const runtime=identity(rowRuntime);
import layers from '../prism/nonlinear-layers.json' with {type:'json'};
import text from '../prism/semantic-trunk.json' with {type:'json'};
import prior from '../prism/activation-control.json' with {type:'json'};
import report from '../prism/shared-provider.json' with {type:'json'};

test('independent live sequences share one projection and activation provider without crossing causal state',()=>{
  assert.equal(report.module,text.wasm);
  assert.equal(report.module,layers.guest);
  assert.equal(report.activation,layers.activation);
  assert.equal(report.activation,text.activation);
  assert.equal(report.layers,identity(layers));
  assert.equal(report.text,identity(text));
  const clients={qwen:layers.qwen,text,muse:layers.muse};
  assert.equal(report.steps.length,Object.values(clients).reduce((n,c)=>n+c.steps.length,0));
  for(const [name,client] of Object.entries(clients)){
    const steps=report.steps.filter(s=>s.client===name);
    assert.equal(steps.length,client.steps.length);
    for(const [i,s] of steps.entries()){
      const target=client.steps[i];
      assert.equal(s.position,i);
      assert.equal(s.successor,target.successor);
      assert.equal(target.predecessor,steps[i-1]?.successor??null);
      const observations=client===text?{output:{kappa:target.scores,words:text.comparisons[i].logits}}:target.activations;
      assert.equal(s.observed,identity(observations));
      assert.ok(s.products>0&&s.live<=s.grant&&s.grant<=report.capacity);
    }
  }
  for(const field of ['reads','bytes','avoidedBytes','products','activations','activationHits','stagedBytes','directBytes','inputBytes','activationBytesAvoided','shapeIndependentHits'])
    assert.equal(report.steps.reduce((s,item)=>s+item[field],0),report.rows[field]);
  assert.ok(report.rows.avoidedBytes>0);
  assert.equal(report.ops.stateBytes,0);
  assert.deepEqual(report.released,{state:0,rows:0});
});

test('activation sharing across projection heights preserves both arithmetic and routing',()=>{
  assert.notEqual(report.module,prior.module);
  assert.equal(report.activation,prior.activation);
  assert.equal(report.steps.length,prior.steps.length);
  for(const [i,s] of report.steps.entries()){
    const before=prior.steps[i];
    for(const field of ['client','position','successor','observed','products'])
      assert.equal(s[field],before[field],field);
    assert.ok(s.shapeIndependentHits>0&&s.shapeIndependentHits<=s.activationHits);
    assert.equal(s.activations+s.activationHits,before.activations+before.activationHits);
    assert.ok(s.activations<before.activations);
    assert.ok(s.inputBytes>0);
    assert.equal(s.bytes+s.avoidedBytes,before.bytes+before.avoidedBytes);
  }
  assert.ok(report.rows.inputBytes<prior.rows.inputBytes);
});

test('the witness joins the three original comparison records with the implementation and their common capability set',()=>{
  const {admission:a}=report;
  assert.equal(a.scope,'comparison');
  assert.equal(a.runtime,runtime);
  const provider=identity({runtime,arithmetic:[arithmetic,encodedArithmetic].sort(),
    wasm:report.module,rowImplementation,activation:report.activation});
  assert.equal(a.provider,provider);
  const approved=new Map([[text.binding,identity(text)],[layers.qwen.binding,identity(layers)],
    [layers.muse.binding,identity(layers)]]);
  const expected=new Set(approved.values());
  const bindings=[],counts={},grants=[];
  for(const [relation,subject,receipt] of a.obligations){
    assert.ok(expected.has(receipt));
    counts[relation]=(counts[relation]??0)+1;
    if(relation==='binding'){
      assert.equal(approved.get(subject),receipt);
      bindings.push(subject);
    }
    grants.push([identity({relation,subject}),receipt]);
  }
  const requirements=grants.map(([key])=>key);
  assert.deepEqual([...new Set(requirements)].sort(),requirements);
  assert.deepEqual(bindings.sort(),[...approved.keys()].sort());
  assert.deepEqual(a.counts,counts);
  assert.ok(a.distinct<a.occurrences);
  for(const r of ['mathematical','execution','index','representation'])assert.ok(a.counts[r]>0);
  assert.equal(a.verified,a.distinct+bindings.length);
  assert.equal(a.verified,requirements.length);
  const subject=identity({capabilities:capabilityGuest.modelKappa,bindings,requirements});
  assert.equal(a.subject,subject);
  assert.equal(a.authority,identity({subject,provider,grants}));
  assert.equal(a.attributes['prism.requirements.total'],a.occurrences);
  assert.equal(a.attributes['prism.requirements.distinct'],a.distinct);
  assert.equal(a.attributes['prism.bindings'],bindings.length);
  assert.equal(a.attributes['prism.provider.kappa'],provider);
  assert.equal(a.attributes['prism.graph.kappa'],subject);
  assert.equal(a.attributes['vtensor.outcome'],'ok');
  // The capability guest checks every word, including the final partial word.
  assert.deepEqual(missing(requirements,requirements,requirements.slice(0,-1)),requirements.slice(-1));
});
