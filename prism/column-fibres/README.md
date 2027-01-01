# What can an activation prove before the first weight read?

The [compiler](../../tools/column-fibres/lower.mjs) derives a diagnostic from the published browser dispatcher. It observes the actual quantized inputs at the conversion barrier, before the first gather of each routed projection. It borrows the dispatcher's incidence mapping and the axis over which an immutable operand is shared. Every consumer retains its own scale, ordered floating point fold, output and permission to use the operand.

## Two different kinds of demand

For a fixed coefficient coordinate, let x and y be two integer activation slices. Choose any nonzero pivot x[k]. The [typed relation](../obligations/column-fibres.mjs) checks y[k] is nonzero and x[i] y[k] = y[i] x[k] at every position. Cross products use the signed range proven by the codec. This establishes a rational ratio between the two exact integer results for every shared coefficient vector. Zero, equal, opposite, other proportional and independent incidences are counted separately. Independent here means a new direction under this pairwise relation. It makes no claim of linear independence of a set or minimal circuit size.

A zero activation needs no integer multiplication. A proportional result may still need division and multiplication. A single scalar always has the same nonzero direction as another nonzero scalar. These counts cannot predict the cost of resolving an equivalence. Only a position absent for **every** activation in the current expert loses that coefficient dependency. Exact whole-row replay additionally compares the complete quantized row bytes.

## Which encoded bytes could be omitted?

The [decoder comparison](../../tools/column-fibres/witness.mjs) uses the existing reference decoder and the released compact signed-word expression. A witness changes one byte and isolates one coefficient. Where a byte controls multiple coefficients, the [generator](../../tools/column-fibres/witness.rs) checks a second pair with a different value of another byte. The difference of the two coefficient changes has one nonzero lane. A nonzero activation code on that lane guarantees that at least one of the two byte changes affects the exact integer result.

The [proof graph](../../tools/column-fibres/bound.mjs) retains every witnessed lane as a necessary zero for omitting that byte. It finds complete aligned intervals in each support and charges every such interval at the coarsest measured resolution it covers. The maximum number of byte claims per interval across the two codecs gives a conservative upper bound on omissions. The same interval may be charged more than once. The procedure rejects a byte with no witness.

This bound applies to choosing a fixed subset of the current encoded bytes using only activation values and the codec, before learning specific coefficient values. It excludes the separately accounted binary16 scales. It does not apply to a new encoding, prior verified weight information, conditional reads based on earlier weight values or restored results. Even a provably absent coefficient grants no permission to skip an outstanding integrity check.

## Reproduction

* Run `node --test test/browser-column-fibres*.test.mjs`. The tests check the emitted observer against primitive integer coordinates and exercise the byte ownership bounds.
* Run `node tools/column-fibres/verify.mjs prism/column-fibres` to reproduce the witness and program identities and check the [Console receipt](equivalence.json) against its [graph](graph.json).
* Run `bash tools/column-fibres/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` with the browser build toolchain and local checkpoint to collect new measurements. The procedure reconstructs the released WASM before inserting the observer. It compares operand order, token usage, reported scores and routed work against the admitted browser. The prompt and generation observations remain local. The public graph carries operation IDs, dependency edges and commitments.

Neither workload exposed a completely unused expert or an identical complete activation row in the same expert. The diagnostic adds work and its clocks are excluded from performance decisions. The released worker and arithmetic remain unchanged.
