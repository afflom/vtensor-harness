const EMBED: &WorkingSet = &WorkingSet::new(&[Port::token_embd]);
const HEAD: &WorkingSet = &WorkingSet::new(&[Port::output_hc_norm,Port::output_hc_down,Port::output_hc_up]);
const PREDICT: &WorkingSet = &WorkingSet::new(&[Port::output]);
const RESTORE: &WorkingSet = &WorkingSet::new(&[Port::indexer_k_norm]);
const CHECK_DELTA: &WorkingSet = &WorkingSet::new(&[Port::ssm_conv1d]);
const EXPERT_INPUT: &WorkingSet = &WorkingSet::new(&[Port::ffn_down_exps,Port::ffn_down_shexp,Port::ffn_gate_exps,Port::ffn_gate_shexp,Port::ffn_up_exps,Port::ffn_up_shexp]);
const ROUTED_PORTS:[Port;3]=[Port::ffn_gate_exps,Port::ffn_up_exps,Port::ffn_down_exps];
const DENSE_PORTS:[Port;3]=[Port::ffn_gate_shexp,Port::ffn_up_shexp,Port::ffn_down_shexp];
const TERMS_PORTS:[Port;2]=[Port::ffn_gate_inp,Port::ffn_gate_inp_shexp];
const ATTENTION_PORTS:[Port;3]=[Port::hc_attn_norm,Port::hc_attn_down_inject,Port::hc_attn_up];
const FEED_PORTS:[Port;3]=[Port::hc_ffn_norm,Port::hc_ffn_down_inject,Port::hc_ffn_up];
const HEAD_PORTS:[Port;3]=[Port::output_hc_norm,Port::output_hc_down,Port::output_hc_up];
const INPUT_EMBEDDING:Port=Port::token_embd;
const INPUT_VOCABULARY:Port=Port::output;
const INPUT_LOOKUP:Port=Port::per_layer_token_embd;
const INPUT_CONDITION_KEY:Port=Port::ple_key;
const INPUT_CONDITION_VALUE:Port=Port::ple_value;
const INPUT_CONDITION_KEY_NORM:Port=Port::ple_norm_key;
const INPUT_CONDITION_QUERY_NORM:Port=Port::ple_norm_query;
const INPUT_CONDITION_BRANCH_NORM:Port=Port::ple_norm_conv;
const INPUT_CONDITION_KERNEL:Port=Port::ple_conv1d;
const INPUT_CHANNELS:Port=Port::attn_qkv_gate;
const INPUT_GATES:Port=Port::ssm_beta_alpha;
const INPUT_BIAS:Port=Port::ssm_dt_bias;
const INPUT_DECAY:Port=Port::ssm_a;
const INPUT_RECURRENCE_KERNEL:Port=Port::ssm_conv1d;
const INPUT_STATE_NORM:Port=Port::ssm_norm;
const INPUT_STATE_OUTPUT:Port=Port::ssm_out;
const INPUT_QUERY_DOT:Port=Port::attn_q;
const INPUT_QUERY_NORM:Port=Port::attn_q_norm;
const INPUT_KEY_DOT:Port=Port::attn_k;
const INPUT_KEY_NORM:Port=Port::attn_k_norm;
const INPUT_VALUE_DOT:Port=Port::attn_v;
const INPUT_POOL_KEY:Port=Port::indexer_k_proj;
const INPUT_POOL_NORM:Port=Port::indexer_k_norm;
const INPUT_QUERY_POOL:Port=Port::indexer_q_proj;
const INPUT_QUERY_POOL_NORM:Port=Port::indexer_q_norm;
const INPUT_ATTENTION_OUTPUT:Port=Port::attn_output;
macro_rules! state_only { ($host:ident,$p0:expr) => {{
let _v0 = $p0;
let (_v1,_v2,_v3) = Layer(($host).0,($host).1,const { &WorkingSet::new(&[Port::per_layer_token_embd,Port::ple_key,Port::ple_norm_key,Port::ple_norm_query,Port::ple_value,Port::ple_norm_conv,Port::ple_conv1d,Port::hc_attn_norm,Port::hc_attn_down_inject,Port::hc_attn_up]) }).prepare_attention(_v0);
let (_v4,_v5) = Layer(($host).0,($host).1,const { &WorkingSet::new(&[Port::attn_qkv_gate,Port::ssm_conv1d,Port::ssm_beta_alpha,Port::ssm_dt_bias,Port::ssm_a,Port::attn_k,Port::attn_k_norm,Port::attn_v,Port::indexer_k_proj,Port::indexer_k_norm]) }).advance_state(_v1,_v2);
_v4
}}; }

macro_rules! stage_output { ($host:ident,$p0:expr) => {{
let _v0 = $p0;
let (_v1,_v2,_v3) = Layer(($host).0,($host).1,const { &WorkingSet::new(&[Port::per_layer_token_embd,Port::ple_key,Port::ple_norm_key,Port::ple_norm_query,Port::ple_value,Port::ple_norm_conv,Port::ple_conv1d,Port::hc_attn_norm,Port::hc_attn_down_inject,Port::hc_attn_up]) }).prepare_attention(_v0);
let (_v4,_v5) = Layer(($host).0,($host).1,const { &WorkingSet::new(&[Port::attn_qkv_gate,Port::ssm_conv1d,Port::ssm_beta_alpha,Port::ssm_dt_bias,Port::ssm_a,Port::attn_k,Port::attn_k_norm,Port::attn_v,Port::indexer_k_proj,Port::indexer_k_norm,Port::ssm_norm,Port::ssm_out,Port::attn_q,Port::attn_q_norm,Port::attn_output,Port::indexer_q_proj,Port::indexer_q_norm]) }).advance_state(_v1,_v2);
let _v6 = Layer(($host).0,($host).1,const { &WorkingSet::new(&[]) }).apply_attention(_v4,_v5,_v3);
let (_v7,_v8,_v9) = Layer(($host).0,($host).1,const { &WorkingSet::new(&[Port::hc_ffn_norm,Port::hc_ffn_down_inject,Port::hc_ffn_up]) }).prepare_feed(_v6);
let _v10 = Layer(($host).0,($host).1,const { &WorkingSet::new(&[Port::ffn_gate_inp,Port::ffn_gate_inp_shexp]) }).feed(_v8);
let _v11 = Layer(($host).0,($host).1,const { &WorkingSet::new(&[]) }).apply_feed(_v7,_v10,_v9);
_v11
}}; }

macro_rules! expert_output { ($host:ident,$p0:expr) => {{
let _v0 = $p0;
let (_v1,_v2,_v3) = Layer(($host).0,($host).1,const { &WorkingSet::new(&[Port::ffn_gate_exps,Port::ffn_gate_shexp,Port::ffn_up_exps,Port::ffn_up_shexp,Port::ffn_down_exps,Port::ffn_down_shexp]) }).paired_projection(_v0);
let _v4 = Layer(($host).0,($host).1,const { &WorkingSet::new(&[]) }).gated_product(_v1,_v2);
let _v5 = Layer(($host).0,($host).1,const { &WorkingSet::new(&[]) }).down_projection(_v3,_v4);
_v5
}}; }
