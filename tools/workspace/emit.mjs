// Run inside a prepared service checkout. Console receives the public
// application contract and its control vectors, never customer inputs.
import assert from 'node:assert/strict';
import {consoleCall,issue,writeRecord} from '../qualify-flows.mjs';
import model from '../../prism/harness-model.json' with {type:'json'};
import {readFileSync} from 'node:fs';
const prior=JSON.parse(readFileSync('prism/emission.json'));
import {patchSet} from '../release-contract.mjs';
const {modelKappa}=model;
const {flowControl,execution,runtime}=model.facets.desiredState;
assert.equal(runtime.patchKappa,patchSet());
const validation=await consoleCall('prism_model_graph',{action:'validate_completeness',prismModel:model});
assert(validation.complete&&validation.semanticValid&&!validation.contradictions.length);
assert.equal(validation.modelKappa,modelKappa);
console.error('Verified application',modelKappa);
const wasm=await consoleCall('prism_compile',{action:'compile_wasm',prismModel:model});
assert(wasm.compiled&&wasm.conforms&&wasm.modelKappa===modelKappa);
const runs=[];
for(const {executionResult:{x,y,event:index,state}} of prior.runs){
  const event=Object.keys(prior.wasm.umlEventIndex).find(k=>prior.wasm.umlEventIndex[k]===index);
  const response=await consoleCall('prism_run_app',{prismModel:model,x,y,state,event});
  assert.equal(response.status,'executed');
  assert.equal(response.modelKappa,modelKappa);
  runs.push(response);
}
const flow=await issue({action:'create',initialCredits:flowControl.initialCredits,
  steps:execution.sequence.steps.map((id,i,steps)=>({id,requires:i?[steps[i-1]]:[],payloadKappa:i?wasm.blake3:modelKappa}))});
writeRecord('prism/emission.json',{validation,wasm,runs});
writeRecord('prism/flow.json',flow);
const bound=await import('../../src/prism/admission.mjs');
assert.equal(bound.modelKappa,modelKappa);
console.log({modelKappa,vectors:runs.length,checkpointKappa:bound.checkpointKappa});
