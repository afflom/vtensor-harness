# One definition, many operands

## The model boundary

A sufficient description of a causal model is a typed, indexed transition with a readout. For an ordered position t, let E be the embedding relation, F the layer transition, and R the readout. The layer domain, weights, valid positions and initial state are bindings.

```
x[0,t]                 = E(parameters, input, t)
(x[l+1,t], state[l,t]) = F(kind[l], parameters[l], x[l,t], state[l,t-1], visible(t))
logits[t]              = R(parameters, x[end,t])
```

The definition of F needs the exact routing and tie rules, index visibility, attention or recurrence equations, normalization, nonlinearities, residual paths and reduction order. An address resolves a typed operand. A provider plan chooses a permitted representation of that operation. An execution identity binds the definition to a concrete shape, operand identities, ordered selection, activation and causal state. The same definition alone cannot justify reuse of an output.

The [decoder transition](decoder.md) declares which step writes each state input for the next position. An index relation can consume the ordered selection produced by a preceding step. Its dependencies travel with the plan, so a provider with only dense dot-product evidence cannot satisfy a selected contraction.

A useful minimality criterion is observational. Two state descriptions may merge only if every admissible continuation has the same observable result under the numerical contract. A predictive summary has a weaker obligation because a mistaken forecast can change placement cost without altering that result. There is no claim of a globally shortest description of Qwen.

## The implemented family

The [indexed program](transform.json) declares numerical domains and operators separately. An operator states the ordered input and output domains, its index relation, evaluation semantics, permitted equivalences and verification obligations. The compiler understands pointwise joins and ordered reductions over named sets of axes. A selection substitutes an index domain before a reduction. A causal edge names a predecessor input. Reachability starts at the result. There is no opcode for a model architecture or for SwiGLU.

For the routed branch, let s be a slot in the actual ordered selection, e its expert and r its coefficient. The equations below abbreviate the numerical contract of each dot.

```
g[s,i] = sum_j Wgate[e(s),i,j] x[j]
u[s,i] = sum_j Wup[e(s),i,j]   x[j]
z[s,i] = (g[s,i] sigmoid(g[s,i])) u[s,i]
y[k]   = sum_s r[s] (sum_i Wdown[e(s),k,i] z[s,i])
```

The [lowerer](../src/prism/transform.mjs) assigns local axis numbers by first incidence. Labels may repeat. The expression key includes ordered operands, their formal argument positions, numerical domains, free and bound axes, the selection and state dependencies. A port can occur at several nodes. Renaming a port keeps its ordinal. Exchanging the operands that feed the sigmoid and linear legs changes the ordered expression. The operation identity is shared by dense and indexed dots. Their result identities differ.

A family binding unifies actual extents, checks the codec registry and maps logical views to addressed storage. The same logical projection can occupy its own tensor or a slice with a different physical stride. Offsets are measured in logical elements. The codec translates them to bytes. A compatible layout alone supplies no evidence that two checkpoints contain the same values. Structural compilation never unrolls a layer count or a parameter count.

The [release adapter](../src/prism/qwen.mjs) checks the expression identity and port count against the admitted graph. During [browser activation](../src/prism/paging.mjs), each active family binds header dimensions and codec to its declared ports. The worker checks each requested layout against those bindings. GGML can attach the selection to separate or fused gate/up contractions. Masked cache slots remain outside the total-selection kernel. The released checkpoint uses separate weights. Fused-layout checks are controlled fixtures.

The [compiler tests](../test/transform.test.mjs) cover dense, routed, shared and fused operands. Operation coverage filters eligible capabilities independently of labels. The caller still needs the actual authorization, verified evidence and physical cost model before execution. Changing a declared numerical operation requires a compatible provider. Describing an operation never generates an unverified implementation of it.

The definition scales with the number of different operations and relations. The binding table scales with tensors and the payload with parameters. Changing cardinality alone cannot justify pricing a different physical execution at the same cost. This lowering governs the routed projection boundary. GGML still implements routing, the nonlinear join and mixture reduction. The application guest checks admission and lifecycle. It does not emit the full neural network.

## Lowering a dense operation

The same dot declaration in the release can serve a two-axis weight. Slot numbers below refer to binders in this example. The names are diagnostic. No routing relation or dummy expert axis participates.

```js
import {lower} from './src/prism/transform.mjs'
import spec from './prism/transform.json' with {type:'json'}

const dense = lower({
  ...spec,
  axes: ['input', 'output'],
  inputs: [{name:'x', domain:0, axes:[0]}],
  weights: [{name:'w', domain:1, axes:[0,1]}],
  steps: [{op:'dot', args:[{weight:0},{input:0}], reduce:[0]}]
})

const family = dense.family()
family.bind(0, [256, 512], spec.codecs[0].format)
const [contraction] = family.resolve()
```

Operand axes are fastest first. The output axis is whatever remains after removing the bound reduction domain. An explicit `output` can permute the free axes. A repeated weight reference resolves to the same binding even when the consuming nodes have different activation sources. Multiple views can share an addressed allocation by specifying its `address`, `extents` and per-axis `offset`. The binding stage checks that views fit and that the physical descriptions of the same backing agree.

A node that uses a selection replaces the declared operand axis by the axes of the index input. The selected slots and the entire expert domain have separate binders. The importer must still validate the actual selected ordinals. An ordered mixture reduction consumes the selected slots. The compiler can also describe a dependency on a prior state input. It does not infer the recurrence or grant access to that state.

## Four provider obligations

| Relation | Evidence subject |
| --- | --- |
| Mathematical | Typed operation and numerical evaluation rule |
| Index | Ordered operand axes, selected index relation, reduction axes and state |
| Representation | Operand rank, codec and contiguous or strided access |
| Execution | Composition of the above with the required witnesses and permitted equivalences |

Use `family.requirements()` after binding for the actual codec and layout. The program-level requirements describe the declared domain. Both forms of `eligible(candidates, verify)` require a separate verifier for the provider identity, each requirement and the receipt. The API never treats a capability advertisement or a name as evidence. The [independent Muse import](muse/README.md) uses the same interface.

The GGUF importer resolves all storage groups in one family before numbering the physical stages. Separate gate and up have distinct physical stages. A fused gate/up entry owns both logical ports as equal panels. Down retains its logical port and becomes the second physical stage. Duplicate coverage and incomplete partitions are rejected.

## What commutes

For the IQ3 contraction the representation change replaces a grid coordinate and signs by signed alphabet ranks. The Q8 input is already quantized. Equivalence is relative to the original quantized operation. It makes no claim about a pre-quantization dense model.

[The finite check](../tools/prove-ranks.rs) compares every lane, sign pattern, coordinate and odd factor to the reference coefficient map. Equal integer coefficients give equal dot products for every signed activation in range. The endpoint bound covers four products in each 16-bit SIMD partial and all scaled terms in the 32-bit block sum. Each block then uses the original binary32 scaling, reduction order and codec normalization. Induction over blocks preserves the row result provided both realizations implement that order.

[The SIMD128 check](../tools/check-rank-rows.rs) overwrites the encoded source after publication, changes activations and compares output bits at strip boundaries. This and the [live numerical comparison](verification.json) exercise the implementation. They are finite tests, not a formal proof of every compiled floating-point execution.

## What survives

An expert may publish signed ranks during a contraction. An atomic count and the worker join must establish that all rows were written before releasing the encoded lease. The active view remains independently consumable across later selections. The backing identity survives physical retirement.

[Demand history](../src/prism/demand.mjs) scores a forecast before its outcome enters the statistics. It counts one transition per ordered family selection, censors aggregate prompts and shares predictions among sibling projections. The planner splits run lengths only when the log-likelihood gain pays the extra BIC parameter cost. It sums continuation probabilities through identified states and closes the pooled tail using its observed return and departure counts. A tail without an observed departure credits just the measured next transition. The expected run influences admission only. It cannot introduce an expert, skip arithmetic or establish a causal predecessor.

### Browser admission

The first word of a prepared view is an atomic row witness. Its alignment is part of the binding. A smaller encoded tensor can leave a hole that starts between words. The provider computes the first aligned start *before* choosing victims, includes the leading bytes when testing a contiguous run, and returns both unused fragments to the global pool. Pinned operands cannot be moved. An infeasible publication makes no claim and releases no victim.

The row calibration estimates worker milliseconds for an entire expert. For a row team of size W and R rows, the planner scales that estimate by `ceil(R / W) / R` and converts to microseconds. This predicts balanced execution with indivisible rows. Barriers, cache contention, and host load can change actual elapsed time.

The planner measures the cost of restoring an already authenticated expert, excluding the original verification. A current forecast prices its next use directly. For displaced offers with undisclosed demand, the pooled estimate is observed expert restoration time divided by physical bytes retired across the pool. Before any return there is no incurred restoration debt. This rate accounts for realized costs and can underestimate future costs, especially at startup. Growth beyond the displaced span is exposed to turnover according to observed installation distance relative to capacity. Overlapping bytes are charged once.

The OpenTelemetry fields `vtensor.rank.priced`, `vtensor.rank.declined`, `vtensor.rank.displaced_bytes`, `vtensor.rank.restored_bytes` and `vtensor.rank.restored_us` distinguish economic decisions from actual return traffic. The restore time includes measured metadata, the apportioned elapsed read interval and heap installation. It overlaps component spans. Do not add it to total request time.

Run `node tools/observe-demand.mjs` to replay the recorded selections. The live counters distinguish publications, completed borrows, storage claims, releases and planning time. A rank hit counts encoded bytes bypassed by contraction. It cannot by itself establish a disk read saved or a wall-time improvement.
