// Typed capabilities exported by the linked kernels. Composition and
// observation selection belong to the model. State handles are linear.
import assert from 'node:assert/strict';
import {lower} from './workloads.mjs';

const action=(args,...returns)=>({args,returns});
const pure=(...args)=>({args,returns:['integer'],pure:true,fallible:true});
// The kernel ABI declares logical inputs by result type, independently of
// names in the graph, layer number, logical offsets and the transport layout.
// A scoped receiver lives for one call. The compiler builds its set at link time.
const decoder={
  reads:{
    attentionInput:[],attentionGates:[],residual:[],target:[],feedGates:[],
    unit:[],activated:[],batch:[],
    prepared:['per_layer_token_embd','ple_key','ple_value','ple_norm_key','ple_norm_query',
      'ple_norm_conv','ple_conv1d','hc_attn_norm','hc_attn_down_inject','hc_attn_up'],
    updated:['attn_qkv_gate','ssm_beta_alpha','ssm_dt_bias','ssm_a','ssm_conv1d',
      'attn_k','attn_k_norm','attn_v','indexer_k_proj','indexer_k_norm'],
    attentionValues:['ssm_norm','ssm_out','attn_q','attn_q_norm','attn_output',
      'indexer_q_proj','indexer_q_norm'],
    feedInput:['hc_ffn_norm','hc_ffn_down_inject','hc_ffn_up'],
    terms:['ffn_gate_inp','ffn_gate_inp_shexp'],
    gate:['ffn_gate_exps','ffn_gate_shexp'],
    up:['ffn_up_exps','ffn_up_shexp'],
    operand:['ffn_down_exps','ffn_down_shexp']
  },
  receiver(reads) {
    const ports=reads.map(p=>'Port::'+p).join(',');
    return 'Layer(($host).0,($host).1,const { &WorkingSet::new(&['+ports+']) })';
  },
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
// These boundaries are owned by the session and transition codecs. They
// never enter the graph as global grants to a stage or expert.
const boundaries={
  EMBED:['token_embd'], HEAD:['output_hc_norm','output_hc_down','output_hc_up'],
  PREDICT:['output'], RESTORE:['indexer_k_norm'], CHECK_DELTA:['ssm_conv1d']
};
// The outer mixture owns the nested expert demand. Bind the same rights
// for address planning and for execution before consulting any storage.
export function footprint(programs,entry) {
  const reads=new Set();
  for(const call of programs.get(entry).accesses) {
    for(const role of call.reads) reads.add(role);
    if(call.live.includes('terms'))
      for(const role of footprint(programs,'expert_output')) reads.add(role);
  }
  return [...reads].sort();
}
// Selection is a property of a consumer, not a tensor's shape or encoding.
// The index key normalizer runs only when a group closes. Query operands
// enter only after sparse selection starts. Expert offsets are strided.
const conditional=new Set([...boundaries.EMBED,'per_layer_token_embd',
  'indexer_k_norm','indexer_q_proj','indexer_q_norm']);
export function sharedRuns(programs,bindings,page) {
  assert.ok(Number.isSafeInteger(page) && page>0,'invalid page size');
  const live=new Set([...footprint(programs,'stage_output'),...boundaries.HEAD,
    ...boundaries.PREDICT,...boundaries.EMBED]);
  const ranges=[];
  for(const [role,start,size,count,pitch] of bindings) {
    assert.ok(live.has(role),'operand outside decoder');
    assert.ok([start,size,count,pitch,start+size].every(Number.isSafeInteger)
      && start>=0 && size>0 && count>0 && pitch>=0
      && (count===1 || pitch>0),'invalid binding');
    if(pitch || conditional.has(role)) continue;
    ranges.push([Math.floor(start/page),Math.ceil((start+size)/page)]);
  }
  const runs=[];
  for(const [first,end] of ranges.sort(([a],[b])=>a-b)) {
    const prior=runs.at(-1);
    if(prior && first<=prior[1]) prior[1]=Math.max(prior[1],end);
    else runs.push([first,end]);
  }
  return runs;
}
export function emitDecoder(programs,ports) {
  const observed=new Set([...programs.values()].flatMap(p=>p.accesses.flatMap(a=>a.reads)));
  for(const port of Object.values(boundaries).flat()) observed.add(port);
  assert.deepEqual([...observed].sort(),[...ports].sort(),'working set differs from linked ports');
  const constants=Object.entries({...boundaries,EXPERT_INPUT:footprint(programs,'expert_output')}).map(([name,roles])=>
    'const '+name+': &WorkingSet = &WorkingSet::new(&['+roles.map(r=>'Port::'+r).join(',')+']);');
  return constants.join('\n')+'\n'+[...programs].map(([key,plan])=>emit(key,plan)).join('\n');
}
export function frameProgram(models,provider,name,observation) {
  assert.ok(Object.hasOwn(providers,provider) && providers[provider].frame,
    'provider has no diskless frame interface');
  const plan=link(models,provider,[name]).get(observation);
  assert.ok(plan,'unbound observation');
  return emit('observe',plan);
}
