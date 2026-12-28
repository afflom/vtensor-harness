# Lowering addressed projections

The portable decoder now derives both ordered coefficient and packed contraction dispatch from the activation consumer registry. Eight wire encodings feed the same registry. The [typed reductions](../src/prism/contractions.mjs) retain their existing floating-point order and the [activation equations](../src/prism/activation-packets.mjs) retain their rounding domains. A shared activation packet does not imply identical weight decoding.

## One logical relation, multiple physical schedules

The [K block definitions](../src/prism/grouped-layout.mjs) resolve each lane to its factor, optional minimum and magnitude fields. The [compact generator](../tools/compact-grouped.mjs) derives loop periods, factor assembly and load strides. It checks all stripe addresses against the resolved layout. The [unrolled generator](../tools/derive-grouped.mjs) emits register loads from those same stripes. A layout that fails the checks stops compilation.

The [signed grid definitions](../src/prism/grid-layout.mjs) describe IQ3_XXS and IQ3_S by field widths, periods and record order. Each logical field has complete bit coverage. The compact sign domain carries even parity. The explicit domain carries an additional magnitude bit and independent sign bits. The grid operand must match the Prism model address. The compiler also checks the finite magnitude range and every parity mapping.

The [grid generator](../tools/derive-grid.mjs) derives group boundaries, code and selector coordinates and the odd multiplier. It checks the indexed expressions across the full block before emitting the Rust loops. Expanded signed vectors and the SIMD orientation implementation consume the same resolved coordinates. Both ordered and packet reductions borrow the same reader. This change concerns how the guests are built. The deployed service and Pages chat have separate release contracts.

## Verification

The [record](lowering.json) binds the reduction, activation plan, layouts, generated code and all six executable identities. The rebuild reproduced the prior decoder release byte for byte for these guests. This preserves their existing numerical comparison results and authorization identities. There is no new latency claim.

Run `npm test` for the packaged tests. [Independent coordinate tests](../test/lowering.test.mjs) check the entire source bit partition, all 256 lane impulses for each IQ3 format, binding errors and the recorded artifacts. The tests also check wire encodings against independent dense and routed model bindings. These checks alone do not rebuild Rust.

For a source rebuild, install the Rust toolchain and targets used by the pinned vTensor checkout. Provide its Git history and locked Cargo dependencies. Run in the extracted decoder directory.

```sh
export VTENSOR_SRC=/path/to/vTensor
build=$(mktemp -d)
bash tools/check-contractions.sh
bash tools/check-lowering.sh "$build" > "$build/observed.json"
cmp prism/lowering.json "$build/observed.json"
```

The first check executes native comparisons and cross-compiles for Thumb and WASM SIMD128. The second rebuilds each WASM program and compares its bytes with the distributed file before emitting the record. A different toolchain may produce different bytes and requires fresh evidence. No ARM firmware was executed in this trial.
