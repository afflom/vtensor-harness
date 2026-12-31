import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {runtimeCompiler} from '../system/contract.mjs';
import {adapters,requirements} from '../system/grants.mjs';

export async function derive(document,folder){
  const {admit,kappa}=await runtimeCompiler(resolve(process.env.HARNESS||'../..'));
  const previous=admit(document);
  const buffer=readFileSync(folder+'/continuation.json');
  const {artifacts,modelKappa:provider}=JSON.parse(buffer);
  const plan=JSON.parse(readFileSync(folder+'/planning.json'));
  assert.equal(plan.decoder,previous.modelKappa);
  assert.equal(provider,previous.execution.provider);
  const {modelKappa,...model}=structuredClone(document.admission.prismModel);
  const x=model.facets.desiredState.execution;
  const [major,minor]=model.version.split('.').map(Number);
  assert(Number.isSafeInteger(major)&&Number.isSafeInteger(minor));
  model.version=model.facets.desiredState.version=[major,minor+1,0].join('.');
  const bindings=Object.fromEntries(adapters.map(path=>[path,[artifacts[path],kappa(readFileSync(path))]]));
  assert(!x.equivalence.substitutions.grants);
  x.equivalence.substitutions.grants={relation:'ordered positive cover',domain:requirements(x),evidence:kappa(buffer),bindings};
  return model;
}
if(import.meta.main){
  const folder=process.argv[2];
  console.log(JSON.stringify(await derive(JSON.parse(readFileSync(folder+'/decoder.json')),folder)));
}
