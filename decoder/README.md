# Prism Qwen Decoder

This evaluation package includes a raw code completion CLI, a browser-target ES module and the numerical evidence for the portable graph. The [installed service](https://github.com/afflom/vtensor-harness/releases/tag/v0.7.25) and the GitHub Pages chat have independent release evidence. Installing this package leaves the service unchanged.

## Run the download

Use Node 22.23.2 or a later release with `import.meta.main`. Extract the archive and run these commands inside it.

```sh
npm ci
npm run verify
npm test
printf 'def cube(x):\n    return' | npm run --silent complete -- --line
```

The first three commands can run without model shards. Completion requires the checkpoint already installed by the [Linux service](https://github.com/afflom/vtensor-harness#run-prism-qwen-coder-as-a-linux-service). The reader uses the same content-addressed directory under `$XDG_DATA_HOME` or `~/.local/share`. The archive contains no model shards, credentials or saved conversations.

The CLI returns literal code. The line contract stops after a whole token containing a newline. Omit `--line` to run to a model termination token. To keep a conversation live use `npm run --silent complete -- --session --line` and send one JSON string per line with the full updated input. See [conversation semantics and timing](prism/dialogue.md).

## Check executable weight reuse

The CLI and browser module use the [same projection guest](prism/rank-projection.md). It compares direct contraction with signed-rank publication and subsequent reads under the current provider grant. [Adaptive pricing and transfer](prism/rank-projection.md#transfer-between-programs) keep execution prices local to the program while retaining verified views under a separate storage grant. OpenTelemetry distinguishes initialization, verification, repeated calibration, delayed demand and inherited reads. Run `node test/rank-projection.test.mjs` to exercise the guest, geometry, capacity and retirement checks.

## Check when a selection can affect inference

Run `node test/visibility.test.mjs` to compare full observations and demand-driven execution across attention layers, including prefill, branches and the first excluded pool. The [selection measurements](prism/attention.md) separate the ranking work from traversal. The [handoff comparison](prism/operand-handoff.md) checks actual products, checkpoint reads, scores and causal continuity with the Qwen weights.

## Check bounded attention

The [attention measurements](prism/normalized-attention.md) compare complete score rows and streamed reductions on the same visible history. Run `node test/normalized-attention.test.mjs` to exercise both numerical contracts, output leases and overlap checks. Run `node test/rank-views.test.mjs` for publication and displacement pricing. The native layer comparison below reproduces the full window experiment.

## Check computation across alternate operation orders

[Execution by dependency](prism/relations.md) documents the two real-weight layer comparisons and fresh state restoration at each position. Run `node test/relations.test.mjs` and `node test/recurrence.test.mjs` to check the release evidence and execute the small live fixtures. The native reproduction requires the separately prepared operands and reference provider.

## Resume under another projection program

With the checkpoint installed, compare either coefficient layout from this directory.

```sh
npm run --silent handoff > forward.json
npm run --silent handoff -- grouped compiled > reverse.json
npm run --silent handoff -- ranked ranked-grouped > prepared.json
npm run --silent handoff -- ranked-grouped ranked > prepared-reverse.json
```

The writer saves the causal state and gives up its execution lease. The replacement resumes once with retained operands and once with empty operand storage. See [handoff measurements](prism/operand-handoff.md) for the cost breakdown and limits. [Text evidence](prism/linked-text.json) covers the current Node and browser-target programs and a prior conversation grant.

## Compare the two projection programs

With the checkpoint installed, run `npm run --silent compare > comparison.json`. The command performs fresh computations in separate Node processes and checks them against recorded native score digests. It then selects a measured program, saves a causal successor, restores it under the other program and evaluates the next position. Progress goes to stderr. The [measurement guide](prism/grouped.md) explains the fields and the scope of the comparison.

## Build from the main checkout

Install the root dependencies and run `node tools/assemble-decoder.mjs .local/decoder` from the repository root, supplying a fresh destination. This materializes the named shared files and decoder sources and rebuilds the portable module. Run the download instructions from that directory.

## Evidence

The portable browser module exports `openTextProvider` from `dist/portable-text.mjs`. Its host supplies the authorized file lease, capacity, telemetry, `dist/ranked-graph.wasm` and `dist/planes.wasm`. See the [provider](src/prism/text-provider.mjs) and [comparison client](tools/raw-comparison.mjs). Browser-target tests used Node. This module is a programming interface and does not install a chat UI.

* [Raw text, native score comparisons and process recovery](prism/raw.md)
* [Deriving projection programs and checking executable equivalence](prism/lowering.md)
* [Generated Q4, Q5 and Q6 projections and a cross-process comparison](prism/grouped.md)
* [Changing the IQ3 projection program between processes](prism/orientation.md)
* [Computational identity and causal state](prism/numerical-continuity.md)

The decoder can resume verified calculation state. The new process still needs its own weight pool. The [measured projection alternatives](prism/orientation-prompt.json) did not demonstrate a cold prompt speedup. The Muse comparison covers layers, not a full Muse chat. The Console receipts cover declared dependencies. Each continuation binds its cross-checkpoint edges and the prior verified checkpoint. The numerical tests are separate. Only the decoder comparisons run in this package. The service tests and binary publication run from the repository root.
