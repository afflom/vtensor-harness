// A complete release trial plus a separate cold diagnostic. The latter
// consumes confirmations from the same worker without storing input text.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
import {deployed} from '../equations/verify.mjs';
import {probeBrowser} from '../probe-browser.mjs';
import {routes} from '../transport-bound.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import reference from '../../prism/verification.json' with {type:'json'};
import parent from '../../prism/lanes/browser.json' with {type:'json'};
import sources from '../../prism/demand/source.json' with {type:'json'};
import {inventory} from './mappings.mjs';

const hash=data=>createHash('sha256').update(data).digest('hex');
export function worker(build){
  const code=readFileSync(join(build,'esm/index.js'),'utf8');
  const worker=JSON.parse(code.match(/^var LLAMA_CPP_WORKER_CODE = (.+);$/m)[1]);
  return {modelKappa:reference.modelKappa,moduleSha256:hash(code),workerSha256:hash(worker)};
}

export function verifyRuns(report){
  assert.equal(report.wasmSha256,parent.wasmSha256);
  assert.equal(report.weights,parent.weights);
  assert.equal(report.worker.modelKappa,parent.worker.modelKappa);
  assert.notEqual(report.worker.workerSha256,parent.worker.workerSha256);
  assert.deepEqual(report.activation.prediction,parent.activation.prediction);
  assert.deepEqual(Object.keys(report.runs).sort(),Object.keys(parent.runs).sort());
  for(const [key,control] of Object.entries(parent.runs)){
    const r=report.runs[key];
    assert.deepEqual(r.scores,control.scores,key);
    assert.deepEqual(r.usage,control.usage,key);
    assert(r.elapsedMs>0&&Number.isSafeInteger(r.sourceBytes)&&r.sourceBytes>=0);
  }
  assert.equal(report.runs.repeat.sourceBytes,0);
}
function outcome({result,receipt,elapsedMs}){
  assert.equal(receipt.modelKappa,reference.modelKappa);
  assert.equal(receipt.costs.unconfirmed,0);
  return {scores:result.choices[0].logprobs.content.map(t=>[t.id,t.top_logprobs.map(p=>[p.id,p.logprob])]),
    usage:receipt.usage,sourceBytes:receipt.costs.sourceBytes,elapsedMs};
}
export async function measure(tree,build,out){
  const {vector,control,coding,weights}=reference;
  const artifact=deployed();
  assert.equal(hash(artifact),parent.wasmSha256);
  const opts={build,artifact,vector,tokens:coding.prompt};
  const {output,unused}=await probeBrowser({...opts,trial:control.vector});
  assert.deepEqual(unused,[]);
  const runs=Object.fromEntries(Object.keys(parent.runs).map(k=>[k,outcome(output[k])]));
  const report={weights,wasmSha256:hash(artifact),worker:worker(build),activation:output.activation,runs};
  verifyRuns(report);
  writeRecord(join(out,'browser.json'),report);
  await diagnose(tree,build,out);
}
export async function diagnose(tree,build,out){
  const {vector,coding,weights}=reference;
  const input=readFileSync('tools/probe-browser.mjs','utf8');
  const mark='requests.push([receipt.stride,receipt.operands]);';
  const target='if (profile) return { prefill: await run({ prompt: tokens, cache_prompt: false }), activation };';
  for(const key of [mark,target])assert.equal(input.split(key).length,2);
  const file=join(tree,'tools/runs.mjs');
  writeFileSync(file,input.replace(mark,`if(receipt.role==='expert')
    requests.push([receipt.stride,receipt.operands,receipt.materialized.sourceRuns]);`)
    .replace(target,target.replace('activation };','activation, requests };')),{flag:'wx'});
  const {probeBrowser:probe}=await import(pathToFileURL(file));
  const {output,unused}=await probe({build,artifact:deployed(),vector,tokens:coding.prompt,recordRoutes:true,trace(){}});
  assert.deepEqual(unused,[]);
  const {requests,prefill}=output;
  const {costs}=prefill.receipt;
  const {scores,usage,sourceBytes}=outcome(prefill);
  assert.deepEqual(scores,coding.native);
  assert.deepEqual(usage,parent.runs.prefill.usage);
  const {groups}=routes({requests,weights,costs});
  const {initial}=sources.diagnostic;
  assert.equal(identity(groups),initial.groups);
  assert.equal(identity(groups.flat()),initial.ordered);
  assert.equal(sourceBytes,initial.graphBytes);
  assert.equal(costs.firstVerifyBytes,initial.expertBytes);
  // On this fixture the catalog mapping is injective. Never derive a
  // physical location from a digest with more than one backing coordinate.
  const {widths,extents}=inventory();
  assert.equal(widths.length,extents.length);
  const lengths=groups.map((group,i)=>{
    const leaves=group.map(id=>extents[id]);
    const count=leaves.filter((e,n)=>!n||e.file!==leaves[n-1].file||e.from!==leaves[n-1].end).length;
    assert.equal(requests[i][2],count,'non-minimal or gapped read cover');
    return count;
  });
  const reads=lengths.reduce((n,r)=>n+r,0);
  assert.equal(costs.sourceRuns-costs.ringRuns,reads);
  assert.equal(costs.localRuns,groups.length);
  assert.equal(costs.leafReads,initial.operands);
  writeRecord(join(out,'ranges.json'),{...initial,reads,
    byGather:identity(lengths),verifiedBytes:costs.firstVerifyBytes,installedBytes:costs.firstInstallBytes,
    transportPeakBytes:costs.transportPeakBytes,worker:worker(build)});
}
if(import.meta.main){
  const [tree,build,out]=process.argv.slice(2).map(s=>resolve(s));
  await measure(tree,build,out);
}
