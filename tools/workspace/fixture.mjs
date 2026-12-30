// Only the published numerical vectors enter the trial. Keep an independent
// expectation so future release fixtures cannot relabel old measurements.
import {identity} from '../../src/prism/intent.mjs';
import release from '../../prism/verification.json' with {type:'json'};
import model from '../../prism/harness-model.json' with {type:'json'};
import {product} from '../../src/prism/qwen.mjs';

export const requests=[release.coding,{prompt:release.vector.prompt,native:release.native}];
export function requestBody({prompt,native}){
  return {prompt,temperature:0,cache_prompt:false,n_probs:native[0][1].length,n_predict:native.length};
}
export const fixture={
  version:product.version,modelKappa:release.modelKappa,weights:release.weights,
  executableSha256:release.executableSha256,context:product.context,
  initialCredits:model.facets.desiredState.flowControl.initialCredits,
  expected:requests.map(r=>({input:identity(requestBody(r)),positions:r.prompt.length,scores:r.native}))
};
if(import.meta.main)console.log(JSON.stringify(fixture,null,2));
