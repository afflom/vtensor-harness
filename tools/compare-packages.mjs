// Each arm boots its own sealed local API, with no shared prompt state.
// Usage: node tools/compare-packages.mjs CONTROL CANDIDATE REQUEST
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import { product } from '../src/prism/qwen.mjs';

const [control,candidate,input] = process.argv.slice(2);
const request = JSON.parse(readFileSync(input));
assert.ok(request.logprobs && request.top_logprobs && request.cache_prompt===false);
const trials = [];
for (const [arm,path] of [['control',control],['candidate',candidate],['candidate',candidate],['control',control]]) {
  const modelKappa = execFileSync(resolve(path),['--version'],{encoding:'utf8'}).trim().split(' ').at(-1);
  assert.equal(modelKappa, arm==='candidate' ? graph.modelKappa : graph.facets.desiredState.execution.schedule.routed.control);
  const {text,metrics,weights,scores,executableSha256} = JSON.parse(execFileSync(process.execPath,
    ['tools/measure-fresh.mjs','native',path,input],{stdio:['ignore','pipe','inherit']}));
  assert.equal(weights,product.root);
  assert.equal(text,scores.map(s=>s.token).join(''));
  const scoreKappa=kappa(Buffer.from(JSON.stringify(scores)));
  if (trials.length) {
    assert.equal(text,trials[0].text);
    assert.equal(scoreKappa,trials[0].scoreKappa);
    assert.equal(metrics.promptTokens,trials[0].metrics.promptTokens);
    assert.equal(metrics.outputTokens,trials[0].metrics.outputTokens);
  }
  const row={arm,modelKappa,executableSha256,text,scoreKappa,scoredTokens:scores.length,metrics};
  console.error(JSON.stringify(row));
  trials.push(row);
}
console.log(JSON.stringify({weights:product.root,request,trials},null,2));
