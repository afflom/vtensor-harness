// Compile-time operand identifiers. Only the two-shard reference uses the names.
#[allow(non_camel_case_types)]
#[derive(Clone, Copy)]
#[repr(usize)]
pub enum Port {
    attn_k,
    attn_k_norm,
    attn_output,
    attn_q,
    attn_q_norm,
    attn_qkv_gate,
    attn_v,
    ffn_down_exps,
    ffn_down_shexp,
    ffn_gate_exps,
    ffn_gate_inp,
    ffn_gate_inp_shexp,
    ffn_gate_shexp,
    ffn_up_exps,
    ffn_up_shexp,
    hc_attn_down_inject,
    hc_attn_norm,
    hc_attn_up,
    hc_ffn_down_inject,
    hc_ffn_norm,
    hc_ffn_up,
    indexer_k_norm,
    indexer_k_proj,
    indexer_q_norm,
    indexer_q_proj,
    output,
    output_hc_down,
    output_hc_norm,
    output_hc_up,
    per_layer_token_embd,
    ple_conv1d,
    ple_key,
    ple_norm_conv,
    ple_norm_key,
    ple_norm_query,
    ple_value,
    ssm_a,
    ssm_beta_alpha,
    ssm_conv1d,
    ssm_dt_bias,
    ssm_norm,
    ssm_out,
    token_embd,
}

// An observation can require only some results of a multi-output kernel.
// The linker materializes each call's rights as a constant, indexed like
// the binding table. No allocation or traversal on the inference path.
pub struct Region<const N: usize>([bool; N]);
impl<const N: usize> Region<N> {
    pub const fn new(ports: &[Port]) -> Self {
        let mut allowed = [false; N];
        let mut i = 0;
        while i < ports.len() {
            allowed[ports[i] as usize] = true;
            i += 1;
        }
        Self(allowed)
    }
    #[inline]
    pub fn resolve(&self, slots: &[usize; N], role: Port) -> usize {
        let i = role as usize;
        assert!(self.0[i], "operand outside working set");
        slots[i].checked_sub(1).expect("unbound operand")
    }
}
