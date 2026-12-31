// Derive a candidate from the exact published continuation and the current
// platform grant. No hand-edited addresses or version numbers.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {runtimeCompiler} from '../system/contract.mjs';
import {resolveProjection} from '../system/projections.mjs';
import {partition} from '../system/partition.mjs';
import {automaton} from '../system/ingress.mjs';
import {inputDomain,adjacency} from '../system/input-domain.mjs';

export async function derive(document,folder){
  const harness=resolve(process.env.HARNESS||'../..');
  const {admit,kappa}=await runtimeCompiler(harness);
  const {language,relations}=await resolveProjection(harness);
  const previous=admit(document);
  const old=readFileSync(folder+'/continuation.json');
  const receipt=JSON.parse(old);
  const {artifacts}=receipt;
  const board=admit(JSON.parse(readFileSync(folder+'/board.json')));
  assert.equal(board.modelKappa,previous.execution.runtime.platform);
  const plan=JSON.parse(readFileSync(folder+'/planning.json'));
  assert.equal(receipt.modelKappa,plan.lifecycle);
  assert.equal(previous.modelKappa,plan.decoder);
  assert.equal(receipt.artifacts['.local/system/partition.rs'],plan.artifacts.partition.address);
  const {modelKappa,...model}=structuredClone(document.admission.prismModel);
  const x=model.facets.desiredState.execution;
  const [major,minor]=model.version.split('.').map(Number);
  assert(Number.isSafeInteger(major)&&Number.isSafeInteger(minor));
  model.version=model.facets.desiredState.version=[major,minor+1,0].join('.');
  const platform=x.equivalence.substitutions.platform;
  const binding=path=>[artifacts[path],kappa(readFileSync(path))];
  for(const path in platform.bindings)platform.bindings[path]=binding(path);
  platform.evidence.unshift(kappa(old));
  const policy=x.runtime.lexical;
  assert(!policy.delivery,'already derived');
  const {machine}=automaton(policy,language);
  const bindings=Object.fromEntries(['src/chat.rs','src/direct.rs','src/image.rs','src/lex.rs'].map(path=>[path,binding(path)]));
  policy.delivery={domain:{...inputDomain,...adjacency},quotient:language.identity(machine),bindings};
  const unit='.local/system/partition.rs';
  bindings[unit]=[artifacts[unit],kappa(Buffer.from(partition(policy,relations.lexical,language)))];
  return model;
}
if(import.meta.main){
  const folder=process.argv[2];
  const model=await derive(JSON.parse(readFileSync(folder+'/decoder.json')),folder);
  console.log(JSON.stringify(model));
}
