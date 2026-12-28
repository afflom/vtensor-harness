import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {contractRows} from '../src/prism/transition.mjs';
import {museDecoder,qwenRecurrentDecoder,arithmetic} from '../src/prism/decoders.mjs';
import {bindMuseText} from '../src/prism/text.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import headers from '../prism/muse/headers.json' with {type:'json'};
import ordered from '../prism/trunk-comparison.json' with {type:'json'};
import encoded from '../prism/encoded-comparison.json' with {type:'json'};
import evidence from '../prism/encoded-residency.json' with {type:'json'};
import model from '../prism/harness-model.json' with {type:'json'};

test('a contraction domain changes precisely the dot laws and their dependent identities',()=>{
  for(const desc of [qwenRecurrentDecoder(),museDecoder()]){
    const other=desc.specialize(encoded.contraction);
    assert.equal(other.program,other.compile());
    assert.notEqual(other.program.definition,desc.program.definition);
    assert.equal(other.specialize(arithmetic).program.definition,desc.program.definition);
    const changed=new Set();
    for(const [i,op] of desc.program.plan.entries()){
      const peer=other.program.plan[i];
      const contract=JSON.parse(op.meaning).primitive==='dot';
      assert.equal(op.operation!==peer.operation,contract);
      assert.equal(op.indices,peer.indices);
      if(contract||op.deps.some(k=>changed.has(k)))changed.add(i);
      assert.equal(op.key!==peer.key,changed.has(i));
    }
    assert.ok(changed.size);
  }
});

test('ordered guest and receipt cannot fulfill an encoded graph, even with the same operands',()=>{
  const fail=()=>assert.fail('unexpected read');
  const a=bindMuseText(headers,fail).greedy;
  const b=bindMuseText(headers,fail,encoded.contraction).greedy;
  assert.notEqual(a.binding,b.binding);
  assert.notDeepEqual(a.requirements,b.requirements);
  const module=readFileSync('dist/decoder.wasm');
  const engine=new WebAssembly.Instance(new WebAssembly.Module(module)).exports;
  const rows=contractRows(engine,engine.memory.buffer.byteLength);
  assert.throws(()=>b.probe(rows),/Incompatible contraction profile/);
  assert.throws(()=>b.session({module},()=>true,undefined,new AbortController().signal),/Incompatible contraction profile/);
  rows.close();
});

test('encoded Qwen follows its own causal chain and matches the CPU reference vocabulary at every tested position',()=>{
  const source=path=>kappa(readFileSync(path));
  assert.equal(encoded.profile,ordered.profile);
  assert.notEqual(encoded.binding,ordered.binding);
  assert.equal(encoded.contraction,identity(encoded.semantics));
  assert.equal(evidence.comparison,identity(encoded));
  assert.equal(evidence.steps.length,encoded.steps.length);
  assert.equal(evidence.costs.encodings+evidence.costs.activationHits,encoded.requests);
  assert.equal(evidence.costs.rowProducts,encoded.rowProducts);
  assert.equal(encoded.adapter,source('tools/encoded-rows.cpp'));
  assert.equal(encoded.reference,identity({base:ordered.reference,adapter:source('tools/dot-profile.hpp'),
    patch:source('tools/dot-profile.patch')}));
  assert.equal(identity(encoded),model.facets.desiredState.execution.decoderConformance.encoded);
  assert.equal(encoded.steps.length,ordered.steps.length);
  assert.ok(encoded.requests>0&&encoded.rowProducts>encoded.requests);
  assert.deepEqual(encoded.tokens,ordered.tokens);
  for(const [i,s] of encoded.steps.entries()){
    assert.equal(s.predecessor,encoded.steps[i-1]?.successor??null);
    assert.notEqual(s.successor,ordered.steps[i].successor);
    assert.equal(s.input,i<encoded.tokens.length?encoded.tokens[i]:encoded.steps[i-1].token);
    assert.equal(s.observations,ordered.steps[i].observations);
    assert.equal(s.words,ordered.steps[i].words);
    const row=evidence.steps[i];
    assert.equal(s.token,row.token);
    assert.equal(row.stagedBytes,0);
    assert.ok(row.directBytes>0&&row.directBytes<=row.bytes);
    for(const key of ['trace','scores','successor'])assert.match(s[key],/^blake3:[0-9a-f]{64}$/);
  }
});
