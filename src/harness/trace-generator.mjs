import { blake3Hex } from '../prism/runtime.mjs';

/**
 * Deterministic workload trace generator for 30B-A3B MoE sparse RowGather
 * and dense layer-major prefill sweeps using real BLAKE3 kappa digests from prism-code.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function tileKappa(label) {
  return `blake3:${blake3Hex(new TextEncoder().encode(label))}`;
}

export function generateMoeDecodeTrace({
  layers = 48,
  experts = 128,
  activeExperts = 8,
  tokens = 16,
  tileBytes = 2 * 1024 * 1024,
  hotExpertBias = 0.65,
  seed = 42,
} = {}) {
  const rand = mulberry32(seed);
  const steps = [];

  for (let tok = 0; tok < tokens; tok += 1) {
    for (let layer = 0; layer < layers; layer += 1) {
      steps.push({
        token: tok,
        layer,
        expert: null,
        role: 'attn_qkv',
        kappa: tileKappa(`L${layer}:attn_qkv`),
        byteLength: tileBytes,
      });

      const picked = new Set();
      while (picked.size < activeExperts) {
        const hot = rand() < hotExpertBias;
        const expertId = hot
          ? Math.floor(rand() * Math.min(24, experts))
          : Math.floor(rand() * experts);
        picked.add(expertId);
      }

      for (const expert of picked) {
        steps.push({
          token: tok,
          layer,
          expert,
          role: 'moe_gate_up',
          kappa: tileKappa(`L${layer}:E${expert}:moe_gate_up`),
          byteLength: tileBytes,
        });
      }
    }
  }

  return steps;
}
