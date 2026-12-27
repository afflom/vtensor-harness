# Prism: Qwen Coder 4

[Open browser chat](https://afflom.github.io/vtensor-harness/) · [Download the Linux x86-64 API](https://github.com/afflom/vtensor-harness/releases/download/v0.7.11/prism-qwen-coder) · [SHA-256](https://github.com/afflom/vtensor-harness/releases/download/v0.7.11/prism-qwen-coder.sha256)

Both applications use the same [Qwen release manifest](prism/qwen.json), coding instructions and [Prism model](prism/harness-model.json). **Prism: Qwen Coder 4** is the application name. Its checkpoint is [Qwen4-35B-A3B, QMint QM-IQ3_S-1bitPLE](https://huggingface.co/qmint-ai/Qwen4-35B-A3B-GGUF/tree/31042fdb397e7edf2b49b8b0c43090049da62250/QM-IQ3_S-1bitPLE) with a coding prompt. There is no separate Coder fine-tune in this release.

## Browser

Open the page and choose **Download & start** once. Plan for 18.54 GB of local storage plus working memory. Verified cached weights load automatically on subsequent visits. The first visit may reload to establish cross-origin isolation through the Pages service worker. Use a secure browser with JSPI, SIMD128, relaxed SIMD, OPFS, workers and shared memory. The browser can run independently of the Linux API.

**Runtime** shows the checkpoint and local cache controls. Use **Save diagnostics** for local OpenTelemetry data. Chats stay in the browser. A browser cache belongs to its origin and is separate from the CLI data directory.

The app uses the established Llama Chat UI and wllama. GGML executes the browser graph in CPU WASM. The vTensor bridge transfers fixed weights and requested per-layer embedding rows through a vRAM ring. The worker reads selected experts directly from the local checkpoint. The browser links the pinned vTensor activation interpreter and Verdant binary32 evaluators into its CPU module. Other graph operations run in the patched GGML browser backend. No WebGPU, alternate model, remote inference or compatibility runtime is selected.

## Local inference API

Download the executable and checksum together. On Linux x86-64 run

```sh
sha256sum -c prism-qwen-coder.sha256
chmod +x prism-qwen-coder
./prism-qwen-coder
```

The executable embeds the launcher, private llama.cpp host, vTensor provider and license notices. The published build requires glibc 2.38 and libstdc++ with GLIBCXX_3.4.32 or newer. No Node installation is needed. It downloads the two verified shards on first use under `$XDG_DATA_HOME/prism-qwen-coder`, or `~/.local/share/prism-qwen-coder` when unset. Interrupted downloads resume only with an exact range response. An existing file with a mismatched identity stops startup.

Use `--port PORT` to choose another loopback port, `--verify` to acquire and verify the package and weights without starting inference, `--version` for the admitted graph identity, or `--licenses` for notices.

```sh
curl -fsS http://127.0.0.1:8080/health
curl -fsS http://127.0.0.1:8080/v1/models
curl -N http://127.0.0.1:8080/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"prism-qwen-coder","messages":[{"role":"user","content":"Explain this expression: a ?? b"}],"stream":true}'
```

The OpenAI-compatible chat route accepts JSON and SSE. Omit the output limit for generation until model end or the context boundary. An explicit system or developer message takes precedence over the coding prompt. The host uses a private Unix socket. The API binds to loopback, has no login and must remain private. Only vTensor is packaged as a GGML compute provider.

A single active sequence owns the full 1,048,576-token window. Concurrent callers wait in arrival order. Disconnecting a queued caller cancels its turn. On Linux, vTensor reserves virtual addresses for the model window. Writes commit physical pages and zeroing a complete private allocation discards its pages. In the browser, each KV tensor grows with the live prefix. Attention and index capacity commit together while recurrent state stays in place. Addressability does not guarantee that a particular machine can allocate every context state. Allocation failures and excess requests surface as errors. There is no automatic prompt shortening, context shift or smaller-model retry. CPU inference on this checkpoint can be very slow.

When the next prompt exactly matches the evaluated tokens still in the provider, both hosts sample from the live output row with the new request’s settings. An extension evaluates only the new suffix. The provider drops the row before changing the sequence. An earlier turn may already have advanced past your prompt, so repeating a chat message can still require prefill. The [verification results](prism/verification.md) separate this case from generation of new tokens.

Both hosts execute the target network directly. The GGUF headers identify the prediction block. Prism verifies its addresses alongside the main network and reports the partition in OpenTelemetry and at `/health`. Only active experts reserve worker space. There is one model context and one sampler per request.

When log probabilities are requested, the host keeps only the requested alternatives and the sampled token. Repeated requests reuse the normalization sum for the live row. A new decode, clear or restore invalidates it.

## Repository agents

With the local API running and this checkout at the matching release, use Node 22 and run

```sh
npm ci
npm run agent -- --task "Review this context contract for missing edge cases." src/prism/context.mjs
```

Before reading any files, the agent checks the graph, weights, worker grant and prediction role against `/health` and reconstructs the provider identity. The agent and server apply the same system prompt policy before admission. The agent verifies the `X-Prism-Provider` response header against the admitted provider before consuming any model output. It reads only explicitly named tracked files and streams a review through the local API. It sends complete files. Suggestions go to stdout and are never executed automatically. Run independent tasks as separate invocations. Use `--system` to provide a task-specific role and `--port` to select a different local port.

### Local agent pipelines

Run `node tools/agent.mjs --pipeline` with one JSON object per line on standard input. Send an ID, task, optional role in `system` and optional tracked file paths in `files`. For example, with the matching local API running, use

```sh
node tools/agent.mjs --pipeline <<'TASKS'
{"id":"reuse","system":"Review numerical correctness.","task":"Which inputs must match before reusing prepared weights?","files":["prism/products/rows.rs"]}
{"id":"cost","task":"Check how cached input is charged.","files":["src/prism/grant.mjs"]}
TASKS
```

The process reads each task in turn. After a successful stream it emits `id`, `modelKappa`, `providerKappa`, `inputKappa`, `receiptKappa`, `content`, `usage`, `reused` and `work`. A second task with the same verified input can reuse the completed greedy answer even if its ID changes. The runner checks the active provider and reads the requested files again before lookup. A change in file contents, instructions, weights or provider changes the input address. `usage` describes the original receipt. `work` counts newly evaluated prompt and generated positions, both zero on replay. The local API holds compressed, verified streams in memory until the API exits. Separate agent processes can reuse the same result. Memory grows with the number and size of distinct completed jobs. Ordinary chat requests stay outside this history. The agent checks the original receipt against the replayed stream before releasing text. A failed task stops the run. Keep pipeline definitions trusted because they select local files. Task responses are data. The runner never executes them. The local model has no hosted token fee. Each job uses local compute and memory, and long prompts can take considerable time.

## Admission, cost and telemetry

The [Prism MCP](https://prism.uor.foundation/mcp) validates the twelve facets, compiles the portable guest and verifies the flow [checkpoint](prism/flow.json). Each client checks the [emission and replays](prism/emission.json) against the graph and sealed SIMD128 package locally. Requests and weights do not go to the modeling service. A missing required observation refuses the operation.

Shard lengths and BLAKE3 identities determine the ordered weight root. The browser authenticates the header and fixed regions of immutable snapshots before resharding. The [expert catalog](prism/experts.json) binds each deferred matrix to a tensor, shard position, stride and payload address. A selected expert must match its published address before the worker writes it into GGML memory. Each indexed read must match the tensor role, stride and extent. Frames carry the payload address and a view address for the graph, file, position and role. Native vTensor uses mapped local files. The verified root binds every compute grant. Native page faults are handled by the OS and are not reported as browser ring transfers.

For each active expert tensor the host grants the worker one immutable Blob slice. Subsequent requests send the selected payload and view addresses. The worker groups missing κ addresses into one local Blob read per selection and verifies each distinct payload. A resident payload can satisfy multiple positions. The ring coalesces adjacent embedding reads while keeping their identities separate. The worker retains the most recently used verified views up to each tensor’s routing or n-gram width. A partial gather replaces only the views it needs. It derives their counts from GGUF, verifies new frames and scatters the ordered selection into GGML scratch space. The plan accounts for the retained payloads separately from the ring. See the [measurement notes](prism/verification.md) for the cost of this reuse.

Both hosts derive the full-restore rule for hybrid sequences with no recurrent snapshots without decoding probe tokens. Native vTensor groups certified operand addresses within a matrix operation, prepares distinct activations once and scatters results in visit order. Distinct input addresses are prepared in parallel. Dense rows and signed Verdant codebook vectors are shared across the active lanes of a row segment. The indexer skips masked products and each attention query retains its own ordered reduction. The x86-64 SIMD product derives its lane count from Verdant and the vector type. A compile-time bound covers every signed integer partial sum. Floating-point reductions retain Verdant’s ordering.

Storage bytes, transported bytes and compute units have independent accounts. The i32 admission guest composes wide debits across limbs. Admission reserves output credit. The first accepted response confirms delivery. Completion requires a terminal choice, validated usage and confirmation of outstanding views. Cancellation and failure use separate transitions. A receipt distinguishes reported input, cache and generated tokens from reserved output. The model declares the logical context. The runtime allocates physical resources as needed. Optional deployment budgets in [config.json](config.json) are explicit controls. The file cannot select a model or override context.

Both applications initialize OpenTelemetry before model acquisition. Spans include facet decisions, model traffic, inference lifetime and token usage. Prompt and reply contents are excluded. Export is opt-in through `telemetry.endpoint` in the browser or `OTEL_EXPORTER_OTLP_ENDPOINT` on Linux. The local API also exposes llama.cpp Prometheus metrics at `/metrics`.

### One activation per host

The [provider contract](src/prism/provider.mjs) combines the verified graph, weights, host API and measured CPU grant into one κ. A launch uses that activation for execution and records its identity in OpenTelemetry and execution receipts. Weight addresses remain independent of the machine. The provider covers the capabilities needed for this computation. It does not request unrelated device permissions.

- Linux uses the CPU count available to the process for both prefill and decode. The local `/health` route reports `providerKappa` and `workers`. Dense F32 copies and eligible indexed rows use checked whole spans. BF16 input conversions preserve the vTensor matrix plan.
- Browser chat uses the reported worker capacity subject to explicit configuration. The defaults for ring placement, slot extent and concurrency come from the bound bridge heap, GGUF workspace, routed expert count and admitted Prism credit and occupancy limits. Each completed read releases its own credit. OpenTelemetry records local expert reads in `vtensor.worker.local_bytes`, confirmed cross-thread weight payload in `vtensor.transport.confirmed_bytes` and total snapshot reads in `vtensor.storage.source_bytes`. These byte counts exclude control messages and do not measure physical disk traffic. The existing limits of the WASM32 address space still apply.
- The [bare-metal provider](prism/products/provider.rs) uses the same activation encoding. A board supplies a trusted activation digest, checkpoint map, BLAKE3, scheduling and settlement. It executes addressed blocks and live activation operations without an allocator, recording separate settlements for each. There is no board-specific firmware or full Qwen inference service in this release.

### Shared arithmetic

[The row program](prism/products/rows.rs) has no OS calls, allocator or model-specific dimensions. Both CPU hosts use it for ordered binary32 dots and Q8_0, IQ3_XXS, IQ3_S, Q4_K, Q5_K and Q6_K contractions. The native planner groups compatible visits and expands each selected block once per worker segment. The [browser dispatcher](pages/products.patch) groups dense inputs by weight address and routed inputs by expert. Its [WebAssembly kernel](pages/activations/src/lib.rs) expands the block once per strip of the GGML tile, keeps independent sums in input order and handles partial strips. A change of broadcast position ends a group before a different weight base can enter. Changed activations receive their own products. Formats, positions and the operation profile must agree before any reuse. This saves repeated unpacking within a batch without retaining a second decoded checkpoint.

The [activation kernels](prism/products/ops.rs) share one numerical implementation across native, browser and bare-metal targets. The gated delta transition decays a working row, contracts with the key, applies the correction and contracts with the query. Exact integer accumulation preserves cancellation and rounds each contraction once. The working state stays in place and scratch holds one factor per supplied gate. RMS preserves the ordered binary64 sum of binary32 squares. Hyper-connection preprocessing preserves connection order and supports both shared weights and per-coordinate gates. The build regenerates the [fixed-point exponential profile](prism/products/exponential.rs) from the locked Verdant source and checks it byte for byte.

The [activation generator](prism/products/vector.mjs) specializes the pinned vTensor program at build time for Linux and WebAssembly. It keeps the SIMD128 grouping and per-row tail rule. The [Linux executor](native/pointwise.rs) partitions output elements across the admitted workers, observes input strides and broadcasts, and stages outputs until all reads have finished. This also covers sliding state-space convolution and in-place views. See [the measurements](prism/verification.md#activation-and-weight-transfer-measurements) for scope and reproduction.

Run `node tools/check-portable.mjs` with the Rust targets declared in the graph installed. It emits a Rust library for each target under `.local/products/`. A bare-metal caller can prepare an immutable block, apply it to independent activation blocks and finish each accumulator in order. The check also runs a local host fixture with a shared activation, five different inputs, a corrupted payload address and a rejected offset. The native build regenerates the [IQ3 tables](prism/products/grid.bin) using the locked [Verdant grid program](prism/products/grid.rs) and requires exact equality.

The board API accepts `Operation::Rms` for one row, `Operation::Hyper` for a token and `Operation::Delta` for a head. Submit these through `Provider::compute` with exclusive output and scratch views. Only publish the working state and outputs after success. To reproduce the Cortex-M4 arithmetic test after the portable build, install Python packages `unicorn` and `pyelftools` in a test environment and run `python3 tools/check-arm.py`.

[Atlas source identities](prism/atlas.json) record the formal reference separately from weights, arithmetic and host builds. Run `node tools/atlas-source.mjs PATH_TO_LEXLEAN` on the recorded revision to compare every source and Lean output against its manifest. This check establishes file identity. It does not prove the learned weights or infer model correctness from the Atlas.

## Build and verification

Use the root of `main` for GitHub Pages. The generated static files are committed alongside their sources. The executable and checksum belong to the corresponding GitHub release. Weights, intermediate builds and test logs stay outside Git.

```sh
npm ci
npm run prism:check
npm test
npm run serve
```

The preview serves the app at `http://127.0.0.1:8787/` and the synthetic streaming benchmark at `/web/index.html`. Use `npm run sweep` to regenerate the benchmark receipt. The packer and synthetic fixtures exercise storage and transport in isolation. They are not model import routes.

* **Prism** — A release change starts with the manifest and model, then requires a fresh MCP validation, WASM emission, replay vectors and verified flow. `tools/identify-qwen.mjs` takes a manifest and shard directory, verifies the publisher checksums and calculates the ordered root. Build the browser catalog with `node tools/index-experts.mjs SHARD_DIRECTORY PATH_TO_CHECK_GGUF_MJS` using the GGUF reader built by the overlay. Its JSON goes to stdout and the catalog κ goes to stderr. `node pages/geometry.mjs --inspect`, run with the patched browser sources as the working directory and the script path resolved from this repository, reports the two provider alignments. A change to any of these inputs requires a new Prism emission.
* **Portable kernels** — Install Rust with the wasm32-unknown-unknown target and run `npm run build:wasm`. The source revisions and digests are in [tools/kernels.lock](tools/kernels.lock). Changed identities require fresh admission.
* **Browser** — Set `VTENSOR_SRC` to a vTensor checkout and install its pinned Rust toolchain with the wasm32-unknown-unknown target. Install Emscripten 4.0.20, CMake, rsync and the standard Unix build tools. Run `npm run pages:build`. Set `PAGING_FIXTURE` to ggml-org/models tinyllamas/stories260K.gguf to run the independent CPU equivalence check in a browser. It compares paged and resident output across KV growth.
* **Release verification** — Build the native package first. Use `npm run pages:build -- --verify` with Chromium installed for the pinned Playwright version. Before staging the site, the build verifies local Qwen weights, compares activations and matrix products for the checkpoint’s row shapes and runs the same numeric prompt on both hosts. It checks an exact repeat, a changed sampler, a ranking that excludes the sampled token, an appended token and its repeat against both hosts. A separate generation with prompt caching disabled checks the continuation. The coding test uses the checkpoint template and tokenizer, reconstructs the n-gram row addresses from GGUF and compares the first prediction after the whole prompt. Any difference in the returned scores fails the build. See [verification results](prism/verification.md).
* **Linux** — Use the pinned [vTensor](https://github.com/afflom/vTensor) Rust toolchain and locked dependencies, CMake and a C++ compiler. Set `VTENSOR_SRC` to its checkout and `NODE_LICENSE` to the license file for the Node distribution used for SEA packaging. Run `npm run native:build`. The build checks the provider digest and the pinned upstream host archive. Find the two release files in `.local/`. A different toolchain can change the provider identity, which requires a new reviewed Prism binding.
