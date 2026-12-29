import { readFileSync, readdirSync } from 'node:fs';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import { canonicalJson } from '../node_modules/prism-code/src/archive.mjs';
import { join } from 'node:path';

// Keep the native and browser adaptations in the admission graph. Adding,
// removing, renaming or editing a patch requires a new emission.
export function patchSet() {
  const entries = {};
  for (const dir of ['native','pages','prism']) {
    for (const file of readdirSync(dir).filter(f => f.endsWith('.patch')).sort()) {
      const path = join(dir,file);
      entries[path] = kappa(readFileSync(path));
    }
  }
  for (const file of ['Cargo.toml', 'Cargo.lock', 'build.sh', 'src/lib.rs']) {
    const path = join('pages', 'activations', file);
    entries[path] = kappa(readFileSync(path));
  }
  for (const file of ['lib.rs','lifecycle.rs','provider.rs','cells.rs','rows.rs','consequence.rs','ops.rs','vector.mjs','scores.rs','exponential.mjs','exponential.rs','reference.rs','grid.rs','grid.bin']) {
    const path = join('prism', 'products', file);
    entries[path] = kappa(readFileSync(path));
  }
  for (const path of [
    'tools/muse-reference.cpp','tools/attention-reference.hpp','tools/muse-trajectory.mjs',
    'tools/extent-reader.mjs','tools/check-muse.sh','tools/frame-shard.cpp','tools/pack-muse.sh',
    'src/prism/trunk.mjs','tools/import-trunk.mjs','tools/trunk-reader.mjs','tools/trunk-fixture.mjs',
    'tools/trunk-reference.hpp','tools/trunk-trial.mjs','tools/check-trunk.sh','tools/trunk-native.mjs',
    'prism/trunk.json','prism/trunk-comparison.json',
    'tools/encoded-rows.cpp','tools/encoded-provider.mjs','tools/encoded-trajectory.mjs',
    'tools/check-encoded.sh','tools/build-encoded.sh','tools/dot-profile.hpp','tools/dot-profile.patch',
    'prism/encoded-comparison.json',
    'src/prism/continuation.mjs','src/native/handoff.mjs','src/native/bundle.mjs','tools/checkpoint-directory.mjs','tools/restart-trial.mjs',
    'tools/check-restart.sh','tools/worker-restart.mjs','tools/handoff-trial.mjs',
    'tools/check-lanes.mjs','native/systemd/prism.service',
    'src/prism/decoders.mjs','src/prism/transition.mjs','src/prism/text.mjs','prism/products/decoder.rs',
    'tools/decoder-operands.mjs','tools/decoder-reference.cpp','tools/decoder-trial.mjs',
    'tools/build-decoder.sh','tools/check-decoder.sh','tools/import-muse.mjs','dist/decoder.wasm',
    'prism/decoder-operands.json','prism/decoder-comparison.json',
    'src/prism/transform.mjs','src/prism/physical.mjs','tools/import-layout.mjs','prism/transform.json','tools/check-qwen.mjs','tools/check-cancellation.mjs',
    'src/prism/demand.mjs','src/prism/executable.mjs','src/prism/lifetime.mjs','src/prism/representation.mjs','tools/browser-ranks.patch','tools/browser-ranks.rs',
    'pages/check-runtime.mjs','tools/check-rank-rows.rs','tools/check-rank-rows.sh',
    'pages/overlay.sh','tools/browser-fold.patch','tools/browser-factors.patch','tools/packed-simd.rs',
    'src/prism/schedule.mjs','src/prism/fulfillment.mjs','prism/fulfillment.json',
    'src/prism/intent.mjs','src/prism/application.mjs','src/prism/numerical.mjs',
    'prism/capabilities.json','prism/tensor-layout.json',
    'src/prism/computation.mjs','src/prism/realization.mjs','prism/computation.json'
  ]) entries[path]=kappa(readFileSync(path));
  // The packaged worker uses the same lowering as the measured native
  // comparison. Bind every stage, including tool-side patches and builders.
  for (const path of [
    'native/build.sh','native/assemble.sh','native/resolve-vector.mjs','native/check-vector.rs',
    'native/check-mean.rs','prism/products/weighted.rs',
    'native/check-panels.rs','native/panels.rs','native/share.rs','src/host/teams.mjs','native/packed.rs','native/recall.rs','prism/products/eligibility.rs','prism/products/packed.rs',
    'prism/products/exposure.rs','prism/products/radix.rs','prism/products/service.rs',
    'tools/down.patch','tools/priced-probes.patch','tools/positions.patch','tools/packed.patch',
    'tools/exposure.patch','tools/radix.patch','tools/service.patch','tools/check-packed.rs',
    'tools/stage-packed.sh','tools/stage-exposure.sh','tools/stage-radix.sh','tools/stage-service.sh',
  ]) entries[path]=kappa(readFileSync(path));
  for (const path of ['native/capacity.rs','tools/stage-leaves.mjs','tools/leaf-x86.rs','tools/leaf-provider.rs',
    'prism/products/admission.rs','prism/products/disclosed.rs','prism/products/symbols.rs','prism/experts.json',
    'src/host/projections.mjs']) entries[path]=kappa(readFileSync(path));
  for (const path of ['native/dense.rs','native/check-dense.rs','native/expert.rs','native/vector.mjs','native/verify-stream.c','src/native/cache.mjs','native/pack.mjs','native/check-projection.rs','native/check-slots.rs','native/schedule.rs','prism/provider.json','src/prism/execution.mjs','tools/emit-lifecycle.mjs','src/prism/facets.mjs','native/pointwise.rs','tools/agent.mjs','src/host/kappa-store.mjs','src/prism/transport.mjs','src/prism/gather.mjs','src/prism/cells.mjs','src/prism/residency.mjs','src/prism/placement.mjs','src/prism/payload.mjs','prism/verifier.json','src/prism/weights.mjs','pages/verifier/payload.c','pages/verifier/build.sh','src/prism/browser.mjs','pages/bind-worker.mjs','native/scores.rs','native/host.sh','pages/build.sh','tools/chat.mjs','src/prism/nextn.mjs','src/prism/paging.mjs','src/prism/context.mjs','native/provider.sh','src/prism/provider.mjs','src/host/llama-server.mjs','src/host/weight-reader.mjs','src/prism/qwen.mjs','src/prism/conversation.mjs','src/native/obligations.mjs','src/prism/grant.mjs','src/native/api.mjs','src/native/sequences.mjs','src/native/demand.mjs','src/host/capacity.mjs', 'src/native/contracts.mjs', 'src/native/output.mjs', 'src/native/responses.mjs', 'src/native/session.mjs','pages/startup.mjs','src/telemetry.mjs']) entries[path]=kappa(readFileSync(path));
  return kappa(new TextEncoder().encode(canonicalJson(entries)));
}
