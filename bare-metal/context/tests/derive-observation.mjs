import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {runtimeCompiler} from '../system/contract.mjs';
import {adapter,dispatch,obligations} from '../system/observation.mjs';

const {admit,kappa}=await runtimeCompiler(resolve(process.env.HARNESS||'../..'));
const folder=process.argv[2];
const read=name=>readFileSync(folder+'/'+name);
const document=JSON.parse(read('decoder.json'));
const {execution}=admit(document);
const {modelKappa:prior,...model}=structuredClone(document.admission.prismModel);
const x=model.facets.desiredState.execution;
const continuation=read('continuation.json');
const {artifacts,modelKappa}=JSON.parse(continuation);
assert.equal(modelKappa,execution.provider);
assert.equal(JSON.parse(read('planning.json')).decoder,prior);
const [major,minor]=model.version.split('.').map(Number);
model.version=model.facets.desiredState.version=[major,minor+1,0].join('.');
assert(!x.equivalence.substitutions.observation);
const bindings=Object.fromEntries(['src/context.rs',adapter].map(path=>[path,
  [artifacts[path],kappa(readFileSync(path))]]));
x.equivalence.substitutions.observation={relation:'ordered observation',
  domain:obligations(x),evidence:kappa(continuation),bindings,ports:dispatch(read('joins.rs').toString())};
console.log(JSON.stringify(model));
