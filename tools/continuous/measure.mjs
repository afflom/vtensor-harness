import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {probeBrowser} from '../probe-browser.mjs';
import {verifyModule} from '../worker-identity.mjs';
import {verifyBrowser} from '../equations/browser.mjs';
import report from '../../prism/verification.json' with {type:'json'};
import reference from '../../prism/subwords/browser.json' with {type:'json'};
import {lower} from './site.mjs';
const build=resolve(process.argv[2]);
const artifact=readFileSync(join(build,'esm/wasm/wllama.wasm'));
const {vector,coding,control,modelKappa,weights}=report;
const worker=verifyModule(build,modelKappa);
assert.deepEqual(worker,reference.worker);
const {compiled,...binding}=await lower();
for(const [name,source] of Object.entries(compiled)){
  assert.equal(readFileSync(join(build,'examples/main/overlay/src/lib/wllama',name+'.mjs'),'utf8'),source);
}
const start=performance.now();
const {output,unused}=await probeBrowser({build,artifact,vector,trial:control.vector,tokens:coding.prompt});
const wallMs=performance.now()-start;
assert.deepEqual(unused,[]);
const runs={};
for(const name of Object.keys(reference.runs)){
  const {result,receipt,elapsedMs}=output[name];
  assert.equal(receipt.modelKappa,modelKappa);
  const scores=result.choices[0].logprobs.content.map(row=>[row.id,row.top_logprobs.map(t=>[t.id,t.logprob])]);
  const {sourceBytes,viewReuses,viewDerivations,hashMicros,localMicros,leafReads}=receipt.costs;
  runs[name]={scores,elapsedMs,usage:receipt.usage,sourceBytes,viewReuses,viewDerivations,hashMicros,localMicros,leafReads};
}
const proof={weights,worker,activation:output.activation,equations:reference.equations,binding,wallMs,
  wasmSha256:createHash('sha256').update(artifact).digest('hex'),runs};
verifyBrowser(proof,artifact);
writeFileSync(process.argv[3],JSON.stringify(proof,null,2)+'\n');
