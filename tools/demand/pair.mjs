import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {deployed} from '../equations/verify.mjs';
import {probeBrowser} from '../probe-browser.mjs';
import reference from '../../prism/verification.json' with {type:'json'};
import release from '../../prism/lanes/browser.json' with {type:'json'};
import paired from '../../prism/lanes/comparison.json' with {type:'json'};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const [control,candidate]=process.argv.slice(2).map(name=>resolve(name));
const artifact=deployed();
const {vector,coding:{prompt:tokens,native}}=reference;
const moduleId=build=>hash(readFileSync(join(build,'esm/index.js')));
assert.equal(hash(artifact),release.wasmSha256);
assert.equal(moduleId(control),release.worker.moduleSha256);
assert.notEqual(moduleId(candidate),moduleId(control));
for(const build of [control,candidate,candidate,control]){
  const {output,unused}=await probeBrowser({build,artifact,vector,tokens,trace(){}});
  assert.deepEqual(unused,[]);
  const {result,elapsedMs,receipt}=output.prefill;
  assert.equal(receipt.modelKappa,reference.modelKappa);
  const scores=result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
  assert.deepEqual(scores,native);
  assert.deepEqual(receipt.usage,release.runs.prefill.usage);
  assert.equal(receipt.costs.unconfirmed,0);
  const {sourceBytes,localMicros,hashMicros,leafReads,firstVerifyBytes,firstInstallBytes,transportPeakBytes}=receipt.costs;
  const controls=paired.fresh.filter(r=>r.wasmSha256===release.wasmSha256);
  assert(controls.length);
  for(const r of controls){
    assert.equal(sourceBytes,r.sourceBytes);
    assert.deepEqual(receipt.usage,r.usage);
  }
  console.log(JSON.stringify({module:moduleId(build),workers:output.activation.workers,elapsedMs,
    usage:receipt.usage,sourceBytes,localMicros,hashMicros,leafReads,firstVerifyBytes,firstInstallBytes,transportPeakBytes}));
}
