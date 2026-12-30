// Observe only the existing worker's confirmations. Leave the timed probe
// and production worker byte-for-byte unchanged.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {worker} from './outcomes.mjs';
import {deployed} from '../equations/verify.mjs';
import {verifyBrowser} from '../equations/browser.mjs';
import {routes} from '../transport-bound.mjs';
import reference from '../../prism/verification.json' with {type:'json'};

export async function capture(tree,build,release){
  const {modelKappa,weights,vector,coding:{prompt:tokens,native}}=reference;
  const artifact=deployed();
  assert.deepEqual(worker(build),release.worker);
  verifyBrowser(release,artifact);
  const file=join(tree,'tools/requests.mjs');
  const text=readFileSync('tools/probe-browser.mjs','utf8');
  const at='if (profile) return { prefill: await run({ prompt: tokens, cache_prompt: false }), activation };';
  assert.equal(text.split(at).length,2);
  writeFileSync(file,text.replace(at,at.replace('activation };','activation, requests };')),{flag:'wx'});
  const {probeBrowser}=await import(pathToFileURL(file));
  const {output,unused}=await probeBrowser({build,artifact,vector,tokens,recordRoutes:true,trace(){}});
  assert.deepEqual(unused,[]);
  const {result,receipt}=output.prefill;
  const scores=result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]);
  assert.deepEqual(scores,native);
  assert.equal(receipt.modelKappa,modelKappa);
  assert.equal(receipt.usage.cached,0);
  assert.equal(receipt.usage.prefill,tokens.length);
  const {costs}=receipt;
  assert.equal(costs.unconfirmed,0);
  return {wasmSha256:release.wasmSha256,usage:receipt.usage,costs,scores,
    ...routes({requests:output.requests,weights,costs})};
}
if(import.meta.main){
  const [tree,build,dir]=process.argv.slice(2);
  const release=JSON.parse(readFileSync(join(dir,'browser.json')));
  console.log(JSON.stringify(await capture(resolve(tree),resolve(build),release)));
}
