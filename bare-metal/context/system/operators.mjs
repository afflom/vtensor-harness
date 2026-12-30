// Typed capabilities exported by the linked kernels. Composition and
// observation selection belong to the model. State handles are linear.
import assert from 'node:assert/strict';
import {lower} from './workloads.mjs';

const action=(args,...returns)=>({args,returns});
const pure=(...args)=>({args,returns:['integer'],pure:true,fallible:true});
const decoder={
  // Named entry points invoked by the decoder. The model chooses the
  // dependency graph. The ABI specifies what each caller can consume.
  entries:{
    stage:{inputs:['stage'],outputs:{state_only:'updated',stage_output:'unit'}},
    expert:{inputs:['expert'],outputs:{expert_output:'batch'}}
  },
  types:['stage','prepared','updated','attentionInput','attentionValues','attentionGates',
    'residual','target','feedInput','feedGates','terms','expert','gate','up','operand','activated','batch','unit'],copy:[],
  operations:{
    prepare_attention:action(['stage'],'prepared','attentionInput','attentionGates'),
    advance_state:action(['prepared','attentionInput'],'updated','attentionValues'),
    apply_attention:action(['updated','attentionValues','attentionGates'],'residual'),
    prepare_feed:action(['residual'],'target','feedInput','feedGates'),
    feed:action(['feedInput'],'terms'),
    apply_feed:action(['target','terms','feedGates'],'unit'),
    paired_projection:action(['expert'],'gate','up','operand'),
    gated_product:action(['gate','up'],'activated'),
    down_projection:action(['operand','activated'],'batch')
  }
};
const signal={
  frame:{inputs:['samples'],output:'integer'},
  types:['samples','integer'],copy:['samples','integer'],
  operations:{
    count:pure('samples'),sum:pure('samples'),dot:pure('samples','samples'),
    multiply:pure('integer','integer'),subtract:pure('integer','integer')
  }
};
export const providers={decoder,signal};

export function link(models, provider, selections) {
  assert.ok(Object.hasOwn(providers,provider),'unknown provider');
  const abi=providers[provider], programs=new Map();
  for(const name of selections) {
    assert.ok(Object.hasOwn(models,name),'unbound workload');
    const plans=lower(models[name],abi);
    if(abi.entries) {
      assert.ok(Object.hasOwn(abi.entries,name),'unknown provider entry');
      assert.deepEqual([...plans.keys()].sort(),Object.keys(abi.entries[name].outputs).sort(),
        'incomplete provider entry');
    }
    for(const [key,plan] of plans) {
      assert.ok(!programs.has(key),'ambiguous observation');
      const entry=abi.entries ? abi.entries[name] : abi.frame;
      assert.deepEqual(plan.inputs,entry.inputs,'wrong provider inputs');
      assert.equal(plan.root,abi.entries ? entry.outputs[key] : entry.output,'wrong provider result');
      programs.set(key,plan);
    }
  }
  assert.ok(programs.size,'empty workload');
  return programs;
}

// Only trusted ABI symbols become Rust identifiers. Diskless model names are
// metadata and never interpolated into a macro definition.
function emit(symbol,plan) {
  return 'macro_rules! '+symbol+plan.source;
}
export function decoderPrograms(models) {
  return link(models,'decoder',Object.keys(decoder.entries));
}
export function emitDecoder(programs) {
  return [...programs].map(([key,plan])=>emit(key,plan)).join('\n');
}
export function frameProgram(models,provider,name,observation) {
  assert.ok(Object.hasOwn(providers,provider) && providers[provider].frame,
    'provider has no diskless frame interface');
  const plan=link(models,provider,[name]).get(observation);
  assert.ok(plan,'unbound observation');
  return emit('observe',plan);
}
