import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compare} from '../tools/compare-releases.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import trial from '../prism/verification.json' with {type:'json'};
import answer from '../prism/answer-trial.json' with {type:'json'};
import metadata from '../package.json' with {type:'json'};

const base={version:metadata.version,model:graph.modelKappa,trial,answer};

test('release comparison reports fresh work and excludes unlike requests or score traces',()=>{
  const other=structuredClone(base);
  const full=compare(base,other);
  assert.match(full,/Chromium coding/);
  assert.match(full,/Linux generation/);
  assert.match(full,/Linux pipeline/);
  other.trial.coding.prompt.reverse();
  other.trial.control.scores[0][0]++;
  other.trial.control.browserScores=structuredClone(other.trial.control.scores);
  const partial=compare(base,other);
  assert.doesNotMatch(partial,/Chromium coding|Linux generation/);
  assert.match(partial,/Linux pipeline/);
  other.answer.task={};
  assert.throws(()=>compare(base,other),/No comparable observations/);
});

test('release comparison rejects mixed builds, cached prompt work and differing checkpoint identities',()=>{
  for(const mutate of [
    r=>r.answer.executableSha256+='x',
    r=>r.trial.modelKappa+='x',
    r=>r.trial.control.browser.cache_n++,
    r=>r.trial.coding.usage.cached++,
    r=>r.answer.runs[0].reused=true,
    r=>r.trial.weights=r.answer.weights='other',
    r=>r.trial.coding.browser.pop()
  ]){
    const other=structuredClone(base);
    mutate(other);
    assert.throws(()=>compare(base,other));
  }
});
