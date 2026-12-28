import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {identity} from '../src/prism/intent.mjs';
import {bindMuseText} from '../src/prism/text.mjs';
import {museDecoder,museTextInput,museReadout,greedySelection} from '../src/prism/decoders.mjs';
import headers from '../prism/muse/headers.json' with {type:'json'};
import report from '../prism/muse/comparison.json' with {type:'json'};
import evidence from '../prism/muse/residency.json' with {type:'json'};

test('the full Muse trajectory covers each layer, KV successor, vocabulary and continuation',()=>{
  const {logits,greedy}=bindMuseText(headers,()=>assert.fail('unexpected operand access'));
  const t=headers.config.text_config;
  assert.equal(report.source,identity(headers));
  assert.equal(report.logits,logits.binding);
  assert.equal(report.binding,greedy.binding);
  assert.equal(report.requirements,identity(greedy.requirements));
  assert.equal(report.wasm,kappa(readFileSync('dist/decoder.wasm')));
  assert.equal(report.reference,identity(['tools/muse-reference.cpp','tools/attention-reference.hpp']
    .map(p=>kappa(readFileSync(p)))));
  assert.deepEqual(report.tokens,[t.bos_token_id]);
  assert.ok(report.steps.length>=report.tokens.length+2);
  const ends=[museTextInput(),museReadout(),greedySelection()].reduce((s,x)=>s+x.labels.length,0);
  const decoder=museDecoder();
  const perLayer=decoder.labels.filter(l=>!['keys','values','kv'].includes(l)).length+2;
  assert.equal(evidence.comparison,identity(report));
  assert.equal(evidence.steps.length,report.steps.length);
  let total=0;
  for(const f of headers.files)for(const [name,tensor] of Object.entries(f.tensors)){
    if(!name.startsWith('model.language_model.')&&name!=='lm_head.weight')continue;
    const [start,end]=tensor.data_offsets;
    total+=name.endsWith('embed_tokens.weight')?(end-start)/t.vocab_size:end-start;
  }
  for(const [i,s] of report.steps.entries()){
    assert.equal(s.input,i<report.tokens.length?report.tokens[i]:report.steps[i-1].token);
    assert.equal(s.predecessor,report.steps[i-1]?.successor??null);
    assert.ok(Number.isSafeInteger(s.token)&&s.token>=0&&s.token<t.vocab_size);
    assert.equal(s.observations,ends+t.num_hidden_layers*perLayer);
    for(const key of ['trace','scores','successor'])assert.match(s[key],/^blake3:[0-9a-f]{64}$/);
    assert.ok(s.words>t.vocab_size);
    const row=evidence.steps[i];
    assert.equal(row.bytes+row.avoidedBytes,(i+1)*total);
    assert.equal(row.bytes,row.sourceBytes);
    assert.equal(row.hits,i+1);
    assert.equal(row.stagedBytes,0);
    assert.ok(row.directBytes>0&&row.directBytes<=row.bytes);
    assert.ok(row.poolPeakBytes<=row.poolCapacityBytes);
    assert.ok(row.linearBytes<=2**32);
  }
});
