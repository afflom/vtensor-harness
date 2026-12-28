# Portable numerical continuity

## What a restored result means

A causal address describes how Prism reached a value. A separate equivalence address covers the position, numerical binding and the entire declared successor state. The [continuation store](restart.md) requires an authorized root and verifies the physical extents before reuse. Neither token agreement nor an equal embedding can authorize a state transfer.

The [decoder compiler](../src/prism/decoders.mjs) assigns the relevant arithmetic law to each operation. Specializing a projection leaves unrelated operations alone. The [executor](../src/prism/transition.mjs) checks each stage against the provider, including its codecs, and includes the actual projection binary, row implementation and activation binary in session evidence. Changing executable bytes requires renewed authority. Reusing a state across equivalent executable implementations requires the same admitted numerical binding. Probes cannot grant verified sessions.

## What changed in execution

The [encoded provider](products/encoded-graph.rs) consumes the pinned Verdant activation encoders and the same signed products, grouped sums and IQ3 grids used by the vTensor backend. It prepares an activation packet in provider memory. One packet can serve several compatible projections when its source, codec and geometry coincide. There is no selection by architecture name. Packet spans, output spans and weight views are checked before use.

The [activation adapter](../src/prism/activation-graph.mjs) reserves the largest required working span across stages. The [guest](products/activation-graph.rs) shares the vTensor implementations of RMS normalization, sigmoid, hyper-connection mixing, gated delta update and readout. A readout can join the update only if the exact successor is consumed and the query is already available. An exclusive unobserved chain can use the fused hyper-connection kernel. Observation preserves each intermediate boundary. Calling the two binaries still transfers activation bytes across their memory boundary.

## Evidence and limits

The [subsequent nonlinear profile](numerical-continuity.md) extends the comparison below to the native main decoder at every layer and checks continuation after two worker replacements. The measurements below describe the earlier numerical profiles.

- The [layer comparison](activation-layers.json) used actual Qwen and Muse operands over five positions each. It checked 585 observed arrays containing 5,177,570 words against a separately composed C++ graph using native activation kernels. The unobserved path also reproduced every output and successor key.
- The [portable Qwen graph](provider-trajectory.json) checked all 40 layers over five positions. It matched 956 observations containing 85,626,973 words, including additional first-layer values. The C++ oracle dispatches projections through the actual native vTensor device. These checks compare composition and physical realizations. The implementations share arithmetic definitions.
- The [packaged graph comparison](provider-boundary.json) uses a second execution with a GGML observation callback. Its entire output score vector matched the unobserved execution bit for bit. The [CPU dot profile with shared activation kernels](activation-trunk.json) differed in all 260 outputs of the first hyper-connection projection. The portable profile matched all 260, then all 8,192 up-projection outputs and all 12,288 joined projection outputs. Its first-layer SiLU and softplus results still differ. The largest absolute error in the first recurrent state fell from 3.64e-5 to 8.94e-8, but 408,145 of 524,288 words still differ. All five greedy tokens matched the packaged runtime. The largest absolute selected-token log-probability difference was 0.129. No state equivalence between these graphs is established.
- The [restart comparison](provider-restart.json) runs three separate processes using the portable graph. It compares every causal successor and the digest of the whole vocabulary score vector against uninterrupted execution. The graph trial continues a fixed prefix. The [separate service trial](handoff.json) submits an actual follow-up message using a private local worker.
- The portable trajectory took 52.84 seconds in one shared-host run, compared with 14.22 seconds in an earlier [CPU trial](encoded-residency.json). Both include instrumentation and exclude opening the checkpoint and running the oracle. The portable trial captured additional first-layer values. Across five positions the activation adapter copied 364,949,360 bytes into its memory and 360,034,160 bytes out. These are logical transfers, not physical disk reads. This experiment establishes no chat latency improvement.

## Cost of a worker change

On this host the [independently authenticated workers](provider-cold-restart.json) spent 45.54 and 44.57 seconds in startup. The [supervised run](provider-restart.json) spent 43.79 seconds once on source authentication and layout admission. The two replacement workers then spent 253 and 272 ms in setup. These measurements begin inside the child process and exclude process launch. Restoring the state took another 790 and 888 ms. The actual new positions took 10.20 and 9.94 seconds. Neither position needed prefix contractions. In both runs every successor, vocabulary score digest and checkpoint root matched.

This removes repeated source authentication during worker replacement while the same trusted supervisor holds the original open files. It does not eliminate the first scan or speed up the contraction itself. The trials used a shared host at different times. The numbers describe these runs only.

## Reproduction

Start with the pinned native libraries, vTensor checkout, prepared wllama tree, local Qwen checkpoint and authenticated Muse and Qwen decoder operands used by the [decoder tests](../tools/check-decoder.sh). Supply the Node include directory containing `node_api.h`. Use a separate empty results directory. The script checks the rebuilt binaries, compiles the activation module for the native and embedded targets and runs the numerical trials in private scratch space.

```sh
VTENSOR_SRC=/path/to/vTensor npm run activations:check -- \
  "$WLLAMA_BUILD" "$DECODER_OPERANDS" "$NODE_INCLUDE" "$RESULTS"
node --test test/activation-graph.test.mjs test/restart-evidence.test.mjs
```

The benchmark profiles are isolated from the shipped chat application. Cross-compiling the activation kernel provides no evidence of board execution, browser durability, full-context stability or an authorized cross-profile import.
