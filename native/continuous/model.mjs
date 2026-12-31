import catalog from '../../prism/experts.json' with {type:'json'};
import layout from '../../prism/tensor-layout.json' with {type:'json'};
import manifest from '../../prism/qwen.json' with {type:'json'};
import graph from '../../prism/harness-model.json' with {type:'json'};
import {bindCheckpoint} from '../../src/prism/application.mjs';
import {compileDictionary} from './dictionary.mjs';

const {identity,execution}=graph.facets.desiredState;
export const dictionary=compileDictionary({
  ...bindCheckpoint(manifest,identity.manifestKappa),catalog,layout,
  units:manifest.geometry.expert_count,paging:execution.paging
});
