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
    'src/prism/projection-mapping.mjs','test/projection-mapping.test.mjs','prism/projection-control.json',
    'tools/compare-prefill.mjs','prism/prompt-runtime.json',
    'tools/check-prompt.sh','tools/prompt-reference.cpp','tools/prompt-demand.mjs','prism/prompt-demand.json','test/prompt-demand.test.mjs',
    'src/prism/decoder-admission.mjs','tools/decoder-runtime.mjs','prism/decoder-runtime.json','test/decoder-admission.test.mjs',
    'src/prism/state-payloads.mjs','test/state-payloads.test.mjs','test/restart.test.mjs',
    'src/prism/history.mjs','tools/measure-history.mjs','prism/history-costs.json','prism/history-control.json','test/history.test.mjs',
    'tools/derive-rank.mjs','src/prism/rank-kernel.mjs','prism/products/rank.rs',
    'tools/rank-reference.patch','tools/trace-rank.sh','tools/rank-trial.mjs','tools/rank-check.rs',
    'tools/check-rank.sh','tools/rank-vectors.mjs','prism/rank.json','test/rank.test.mjs',
    'src/prism/execution-prices.mjs','src/prism/rank-provider.mjs','prism/products/rank-projection.rs','dist/ranked-graph.wasm','dist/ranked-grouped-graph.wasm',
    'prism/growth-control.json','prism/rank-handoff.json','prism/rank-reverse.json',
    'tools/verify-ranked.mjs','tools/measure-ranked.mjs','prism/rank-coverage.json','prism/rank-projection.json',
    'test/rank-projection.test.mjs',
    'src/prism/representation.mjs','src/prism/lifetime.mjs','test/rank-views.test.mjs',
    'src/prism/ordered-attention.mjs','src/prism/normalization.mjs','tools/derive-normalization.mjs',
    'tools/measure-normalized.mjs','test/normalized-attention.test.mjs',
    'src/prism/attention.mjs','src/prism/incidence.mjs','src/prism/selection.mjs',
    'tools/attention-control.mjs','tools/measure-attention.mjs','prism/attention-costs.json','test/attention.test.mjs','test/visibility.test.mjs',
    'tools/row-algebra.mjs','tools/derive-rows.mjs','src/prism/rows.mjs',
    'src/prism/extent-file.mjs','tools/extent-evaluation.mjs','tools/extent-worker.mjs',
    'tools/extent-native.mjs','tools/extent-browser.mjs',
    'src/prism/activation-graph.mjs','prism/products/activation-graph.rs','prism/products/encoded-graph.rs',
    'tools/build-activation-graph.sh','tools/build-encoded-graph.sh','tools/check-activation-graph.sh',
    'tools/measure-recurrence.mjs','prism/transport-control.json','prism/recurrence-costs.json',
    'src/prism/recurrent-state.mjs','tools/derive-recurrence.mjs','prism/products/recurrence.rs',
    'tools/prepare-recurrence.sh','tools/recurrence-check.rs','tools/check-recurrence.sh','test/recurrence.test.mjs',
    'src/prism/half.mjs','prism/products/nonlinear.rs','tools/build-nonlinear.sh','dist/nonlinear.wasm',
    'tools/nonlinear-reference.patch','tools/nonlinear-trial.mjs','prism/nonlinear-layers.json',
    'tools/trace-trunk.cpp','tools/trace-prism.mjs','tools/compare-semantic.mjs','tools/check-semantic.sh',
    'prism/semantic-trunk.json','prism/semantic-restart.json','test/nonlinear.test.mjs',
    'src/prism/coverage.mjs','tools/coverage-profile.mjs','prism/coverage-profile.json',
    'tools/coverage-trial.mjs','prism/coverage.json','test/coverage.test.mjs',
    'src/prism/plane-kernel.mjs','src/prism/planes.mjs','prism/products/planes.rs',
    'prism/products/phases.rs','prism/phases.patch','tools/derive-planes.mjs',
    'tools/check-planes.sh','tools/plane-check.rs','tools/plane-inputs.mjs','tools/plane-vectors.mjs',
    'tools/compare-planes.mjs','dist/planes.wasm','prism/planes-trunk.json','prism/planes-layers.json',
    'prism/row-coverage.json','prism/row-prompt.json','prism/row-runtime.json','test/planes.test.mjs',
    'src/prism/row-functions.mjs','tools/derive-row-functions.mjs','prism/equations.patch',
    'tools/check-row-targets.sh','tools/row-functions-check.rs','dist/equations.wasm','tools/measure-row-functions.mjs',
    'prism/equations-layers.json','prism/equations-trunk.json','prism/row-costs.json','test/row-functions.test.mjs',
    'tools/coverage-restart.mjs','prism/coverage-restart.json',
    'tools/shared-provider.mjs','prism/shared-provider.json','prism/activation-control.json','test/shared-provider.test.mjs',
    'tools/mixed-restart.mjs','prism/mixed-restart.json','test/mixed-restart.test.mjs',
    'tools/flow-integrity.mjs','test/flow-integrity.test.mjs',
    'src/prism/activation-packets.mjs','tools/derive-packing.mjs','dist/compiled-graph.wasm',
    'tools/packing-check.rs','tools/check-packet-targets.sh','tools/packet-trial.mjs','tools/check-packing.sh',
    'tools/compare-packing.mjs','test/packing.test.mjs','prism/packing-prompt.json','prism/packing-costs.json',
    'prism/packing-trunk.json','prism/packing-layers.json',
    'src/prism/contractions.mjs','tools/derive-contractions.mjs','prism/products/contractions.rs',
    'prism/products/factors.rs','dist/factored-graph.wasm','tools/check-factors.sh',
    'prism/factor-costs.json','prism/factor-trunk.json','prism/factor-prompt.json',
    'tools/compare-factors.mjs','tools/isolated-factors.mjs','prism/factor-isolated.json','test/factors.test.mjs',
    'prism/products/direct.rs','tools/prepare-contractions.sh','tools/contraction-check.rs',
    'tools/check-contractions.sh','tools/measure-contractions.mjs','test/contractions.test.mjs',
    'dist/direct-graph.wasm','prism/contraction-costs.json',
    'dist/activation-graph.wasm','dist/encoded-graph.wasm',
    'tools/activation-reference.hpp','tools/activation-reference.patch','tools/activation-trial.mjs',
    'tools/activation-trajectory.mjs','tools/provider-observe.cpp','tools/provider-boundary.mjs',
    'tools/provider-product.hpp','tools/provider-product.patch',
    'prism/activation-layers.json','prism/activation-trunk.json','prism/provider-trajectory.json','prism/provider-boundary.json',
    'tools/muse-reference.cpp','tools/attention-reference.hpp','tools/muse-trajectory.mjs',
    'tools/extent-reader.mjs','tools/check-muse.sh','tools/frame-shard.cpp','tools/pack-muse.sh',
    'src/prism/extents.mjs','src/prism/checkpoint.mjs','tools/checkpoint-headers.mjs',
    'src/prism/fixed.mjs','tools/compile-fixed.mjs','tools/compare-index.mjs','test/fixed.test.mjs',
    'prism/fixed.json','prism/fixed-root.json','prism/fixed.bin','prism/fixed-trial.json',
    'prism/fixed-fresh.json','prism/fixed-comparison.json','test/fixed-trial.test.mjs',
    'src/prism/operand-residency.mjs','tools/operand-pages.cpp','tools/resume-trial.mjs',
    'prism/resume-trial.json','test/resume.test.mjs',
    'tools/projection-handoff.mjs','prism/projection-handoff.json','test/projection-handoff.test.mjs',
    'src/prism/frontier.mjs','tools/frontier-trial.mjs','prism/frontier.json','test/frontier.test.mjs',
    'tools/frontier-text.cpp','tools/frontier-transcript.mjs','prism/frontier-text.json',
    'src/prism/realizations.mjs','tools/relinearize.mjs','tools/relation-trial.mjs',
    'test/relations.test.mjs','tools/check-relations.sh',
    'src/prism/operand-link.mjs','src/prism/operand-proofs.mjs','tools/operand-proofs.mjs',
    'tools/operand-handoff.mjs','test/operand-handoff.test.mjs',
    'src/prism/inference.mjs','tools/inference-trial.mjs','tools/check-inference.sh',
    'test/inference.test.mjs','prism/inference-trial.json','prism/inference-pressure.json',
    'tools/checkpoint-trial.mjs','prism/checkpoint-trial.json','test/checkpoint-demand.test.mjs',
    'src/prism/columns.mjs','src/prism/prediction.mjs','tools/prediction-reference.cpp',
    'tools/prediction-control.py','tools/trace-prediction.sh','tools/prediction-trial.mjs',
    'prism/prediction-stream.json','prism/prediction-residual.json','test/prediction.test.mjs',
    'tools/check-prediction.sh',
    'src/prism/verification.mjs','src/prism/generation.mjs','tools/vocabulary-reference.cpp',
    'tools/verification-reference.cpp','tools/trace-verification.sh','tools/verification-trial.mjs',
    'tools/verification-choice.mjs','tools/decision-report.mjs','prism/decisions.json',
    'test/verification.test.mjs','tools/check-verification.sh',
    'tools/gguf-reader.mjs','src/prism/gguf.mjs','src/prism/gguf-model.mjs',
    'tools/lexicon-reference.cpp','tools/lexical-cases.mjs','prism/byte-domain.json',
    'src/prism/segmentation.mjs','src/prism/lexicon.mjs','tools/verify-lexicon.mjs','prism/lexicon.json',
    'tools/text-binding.mjs','prism/text-binding.json','src/prism/completion.mjs','src/prism/text-provider.mjs',
    'tools/complete.mjs','tools/raw-comparison.mjs','prism/raw.json','test/raw.test.mjs','tools/check-raw.sh',
    'src/prism/grid-layout.mjs','tools/derive-grid.mjs','tools/compact-grouped.mjs',
    'tools/lowering-record.mjs','tools/check-lowering.sh','prism/lowering.json','test/lowering.test.mjs',
    'dist/grouped-graph.wasm','src/prism/grouped-layout.mjs','tools/derive-grouped.mjs',
    'prism/grouped-costs.json','prism/grouped-layers.json','prism/grouped-trunk.json',
    'prism/grouped-prompt.json','prism/grouped-reverse.json','test/grouped.test.mjs',
    'prism/products/orientation.rs','dist/oriented-graph.wasm','tools/check-orientation.sh','tools/measure-orientation.mjs',
    'tools/orientation-prompt.mjs','prism/orientation-layers.json','prism/orientation-trunk.json',
    'prism/orientation-costs.json','prism/orientation-prompt.json','test/orientation.test.mjs',
    'src/prism/dialogue.mjs','tools/dialogue-cli.mjs','prism/dialogue.json','test/dialogue.test.mjs','tools/check-dialogue.sh',
    'src/prism/readouts.mjs','tools/readout-trial.mjs','tools/readout-muse.mjs',
    'tools/readout-report.mjs','prism/readouts.json','test/readouts.test.mjs','tools/check-readouts.sh',
    'src/prism/architecture.mjs','tools/verify-architecture.mjs','prism/architecture.json','test/architecture.test.mjs',
    'src/prism/trunk.mjs','tools/import-trunk.mjs','tools/trunk-reader.mjs','tools/trunk-fixture.mjs',
    'tools/trunk-reference.hpp','tools/trunk-trial.mjs','tools/check-trunk.sh','tools/trunk-native.mjs',
    'prism/trunk.json','prism/trunk-comparison.json',
    'tools/encoded-rows.cpp','tools/encoded-provider.mjs','tools/encoded-trajectory.mjs',
    'tools/check-encoded.sh','tools/build-encoded.sh','tools/dot-profile.hpp','tools/dot-profile.patch',
    'prism/encoded-comparison.json',
    'src/prism/continuation.mjs','src/native/handoff.mjs','src/native/bundle.mjs','tools/checkpoint-directory.mjs','tools/restart-trial.mjs',
    'tools/check-restart.sh','tools/worker-restart.mjs','tools/handoff-trial.mjs',
    'src/prism/decoders.mjs','src/prism/transition.mjs','src/prism/text.mjs','prism/products/decoder.rs',
    'tools/decoder-operands.mjs','tools/decoder-reference.cpp','tools/decoder-trial.mjs',
    'tools/build-decoder.sh','tools/check-decoder.sh','tools/import-muse.mjs','dist/decoder.wasm',
    'prism/decoder-operands.json','prism/decoder-comparison.json',
    'src/prism/transform.mjs','src/prism/physical.mjs','tools/import-layout.mjs','prism/transform.json','tools/check-qwen.mjs','tools/check-cancellation.mjs',
    'src/prism/demand.mjs','src/prism/executable.mjs','tools/browser-ranks.patch','tools/browser-ranks.rs',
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
    'native/share.rs','src/host/teams.mjs','native/packed.rs','native/recall.rs','prism/products/eligibility.rs','prism/products/packed.rs',
    'prism/products/exposure.rs','prism/products/radix.rs','prism/products/service.rs',
    'tools/down.patch','tools/priced-probes.patch','tools/positions.patch','tools/packed.patch',
    'tools/exposure.patch','tools/radix.patch','tools/service.patch','tools/check-packed.rs',
    'tools/stage-packed.sh','tools/stage-exposure.sh','tools/stage-radix.sh','tools/stage-service.sh',
  ]) entries[path]=kappa(readFileSync(path));
  for (const path of ['native/capacity.rs','tools/stage-leaves.mjs','tools/leaf-x86.rs','tools/leaf-provider.rs',
    'prism/products/admission.rs','prism/products/disclosed.rs','prism/products/symbols.rs','prism/experts.json',
    'src/host/projections.mjs']) entries[path]=kappa(readFileSync(path));
  for (const path of ['native/dense.rs','native/check-dense.rs','native/expert.rs','native/vector.mjs','native/verify-stream.c','src/native/cache.mjs','native/pack.mjs','native/check-projection.rs','native/check-slots.rs','native/schedule.rs','prism/provider.json','src/prism/execution.mjs','tools/emit-lifecycle.mjs','src/prism/facets.mjs','native/pointwise.rs','tools/agent.mjs','src/host/kappa-store.mjs','src/prism/transport.mjs','src/prism/gather.mjs','src/prism/cells.mjs','src/prism/residency.mjs','src/prism/placement.mjs','src/prism/payload.mjs','prism/verifier.json','src/prism/weights.mjs','pages/verifier/payload.c','pages/verifier/build.sh','src/prism/browser.mjs','pages/bind-worker.mjs','native/scores.rs','native/host.sh','pages/build.sh','tools/chat.mjs','src/prism/nextn.mjs','src/prism/paging.mjs','src/prism/context.mjs','native/provider.sh','src/prism/provider.mjs','src/host/llama-server.mjs','src/host/weight-reader.mjs','src/prism/qwen.mjs','src/prism/grant.mjs','src/native/api.mjs','pages/startup.mjs','src/telemetry.mjs']) entries[path]=kappa(readFileSync(path));
  return kappa(new TextEncoder().encode(canonicalJson(entries)));
}
