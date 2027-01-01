import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {probeBrowser} from '../probe-browser.mjs';
import {verifyModule} from '../worker-identity.mjs';
import {compile} from '../../native/equations/compiler.mjs';
import report from '../../prism/verification.json' with {type:'json'};
import base from '../../prism/activation/browser.json' with {type:'json'};
const {worker}=base;

const {vector,coding,control,scenarios,reference,modelKappa,weights}=report;
const expected={...Object.fromEntries(Object.entries(scenarios).map(([name,x])=>[name,x.scores])),
  reference,trial:control.scores,prefill:coding.native};
const sha=data=>createHash('sha256').update(data).digest('hex');
export function verifyBrowser(proof,artifact){
  assert.equal(proof.wasmSha256,sha(artifact));
  verifyOutcomes(proof);
}
export function verifyOutcomes(proof){
  assert.equal(proof.equations.contract.program,compile().contract.program);
  assert.equal(proof.equations.adapter.host,'browser');
  assert.equal(proof.weights,weights);
  assert.deepEqual(proof.worker,worker);
  assert.deepEqual(proof.activation.prediction,report.providers.native.prediction);
  assert.deepEqual(Object.keys(proof.runs).sort(),Object.keys(expected).sort());
  for(const [name,rows] of Object.entries(expected)){
    const {scores,usage,elapsedMs,sourceBytes}=proof.runs[name];
    assert.deepEqual(scores,rows,name);
    assert.equal(usage.generated,rows.length);
    if(Object.hasOwn(scenarios,name)){
      assert.equal(usage.cached,scenarios[name].cached);
      assert.equal(usage.prefill,scenarios[name].prefill);
    }
    assert(elapsedMs>0 && Number.isSafeInteger(sourceBytes) && sourceBytes>=0);
  }
  assert.equal(proof.runs.prefill.usage.prefill,coding.prompt.length);
  assert.equal(proof.runs.repeat.sourceBytes,0);
}
if(import.meta.main){
  const build=resolve(process.argv[2]);
  const artifact=readFileSync(join(build,'esm/wasm/wllama.wasm'));
  const equations=JSON.parse(readFileSync(join(build,'equations.json')));
  const observed=verifyModule(build,modelKappa);
  assert.deepEqual(observed,worker);
  const {output,unused}=await probeBrowser({build,artifact,vector,trial:control.vector,tokens:coding.prompt});
  assert.deepEqual(unused,[]);
  const runs={};
  for(const name of Object.keys(expected)){
    const {result,receipt,elapsedMs}=output[name];
    assert.equal(receipt.modelKappa,modelKappa);
    const scores=result.choices[0].logprobs.content.map(row=>[row.id,row.top_logprobs.map(t=>[t.id,t.logprob])]);
    runs[name]={scores,elapsedMs,usage:receipt.usage,sourceBytes:receipt.costs.sourceBytes};
  }
  const proof={weights,worker:observed,activation:output.activation,equations,wasmSha256:sha(artifact),runs};
  writeFileSync(process.argv[3],JSON.stringify(proof,null,2)+'\n');
  verifyBrowser(proof,artifact);
  console.log(proof.wasmSha256);
}
