# vTensor Harness

**[Open Llama Chat in your browser](https://afflom.github.io/vtensor-harness/)**

The Pages app runs llama.cpp in a WebAssembly worker through [wllama](https://github.com/ngxson/wllama/tree/4.1.0/examples/main). No install, account, API key or local server is required. New chats open with [Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B) selected. A coding system prompt applies when you haven't supplied your own. This uses the general Qwen4 model with a [community GGUF quantization](https://huggingface.co/qmint-ai/Qwen4-35B-A3B-GGUF/tree/31042fdb397e7edf2b49b8b0c43090049da62250/QM-IQ3_S-1bitPLE).

If an existing installation shows **Update available**, choose **Reload** in that notification to activate the new worker. An ordinary refresh can keep the previous app active. This update preserves cached models.

1. On your first visit, choose **Download & start** to fetch both GGUF shards (18.54 GB total). The page may reload once to enable shared memory. On later visits the app loads cached weights automatically. Wait for **Running locally** before sending your prompt.
2. Qwen requires WebAssembly JSPI, relaxed SIMD, shared memory, sufficient local storage and RAM for the dense part of the model and its context. The Pages service worker supplies isolation headers so wllama can use multiple CPU workers. Every model uses CPU workers with WebGPU disabled. The weight reader bounds staging memory, but llama.cpp still allocates model, context and compute buffers. Browser and device limits can still prevent loading. The app reports a failed contract and leaves the selected model unchanged.
3. [Models](https://afflom.github.io/vtensor-harness/#/models) also supports public Hugging Face GGUFs and **Open local model** for a single GGUF. For a pack created by `npm run pack:model`, select the layout, metadata and all UORC bundles together. The app checks archive seals, labels and the reconstructed model digest. A successful import opens a chat.
4. Use **Models** to unload models, delete cached weights or adjust **Runtime and load settings**.

Use a current browser with WebAssembly SIMD, workers and origin-private file storage (OPFS). The app caches imported and downloaded weights locally. GitHub Pages serves one JSPI CPU build and the harness WASM bridge. Hugging Face receives requests for models you choose to look up or download. Local imports and prompts stay on device in the built-in chat flow. Clearing site data removes cached models and conversations. Available memory and storage limit model size. Small models can run single-threaded without cross-origin isolation. The browser uses vTensor for weight addressing and wllama for graph execution. Linux uses the vTensor GGML plugin for inference.

### Runtime configuration

Edit [config.json](config.json) at the site root and reload the page. Changing the catalog requires no JavaScript rebuild. The browser revalidates the file on startup and stops if the configuration is unavailable or invalid. The build preserves this file.

- Set `defaultModel` to a catalog ID. Set it to `null` to open Models. Explicit model selections and chat links take precedence.
- Each entry in `models` takes a public HTTPS or relative GGUF `url`. For split weights use the first shard. An explicit `id` keeps saved chats associated with the same model. Omit it to derive an ID from the filename and Hugging Face owner.
- Optional `size` is the initial byte estimate including all shards and any `mmprojUrl`. Download progress and cached files supply measured sizes. A low browser quota estimate triggers a warning. Storage writes can still fail. [Shard preparation](pages/shards.mjs) handles multi-file models with shards larger than the WASM file offset limit using file-backed slices. Individual tensors must still fit within one WASM memory.
- Set `heading`, `label`, `systemPrompt`, `modalities`, `thinking`, `tools` and `minThreads` per model as needed. Omit `load` to use browser CPU concurrency and the llama.cpp batch scheduler. Optional `load.nThreads` and `load.nBatch` set explicit values. The app rejects `load.nContext` and ignores legacy load settings stored by previous versions.

### Memory and execution

- The default model requires `paging` set to the profile in [the Prism graph](prism/harness-model.json). The planner examines every GGUF. Indexed tensors require paging and dense tensors remain resident. All models require JSPI and relaxed SIMD. The app never retries with a different worker layout or compatibility module.
- For resident models, `workerTargetMiB` divides the measured model size by the target and rounds up to a whole number of workers. wllama assigns complete layers, so individual buffers can exceed this target. Multi-threading is required. Keep the result within wllama's limit of 16 workers.
- The top-level `ring` settings control byte offsets and capacity independently of model choice. `ringOffset` must clear the compiled module's heap base. `ringSlots` must be between 1 and 64. Each slot holds at most `slotBytes`. Omit these settings for the [protocol defaults](src/protocol/constants.mjs). The browser reserves the offset plus the slot count times the slot size, rounded up to whole WASM pages.
- Optional `budgets.storageBytes` limits the payload area of the staging ring. `budgets.transportBytes` limits an individual worker response. `budgets.outputTokens` limits one completion within the loaded context. Omitted limits use the requested ring capacity, the protocol ring capacity and the runtime context respectively. A request that exceeds a limit fails before the corresponding operation.
- Optional `budgets.residentBytes` bounds the weight estimate plus the page-rounded staging arena. Before download the full file size is the conservative estimate. At load the planner subtracts indexed extents and adds one page of workspace. Set it to an integer number of bytes if the deployment has a known ceiling. When set, unknown model sizes fail admission. Allow additional memory for the CPU graph, context, and workers. The browser cannot guarantee those allocations.
- A failed load or allocation stops the operation. The user can select another model explicitly in Models.

### Context integrity

The [Prism context contract](src/prism/context.mjs) reads the architecture and context length from GGUF metadata. The default Qwen file declares 1,048,576 tokens. Before activation and generation, the browser requires the training length and effective server slot to equal the declaration. OpenTelemetry records the declared, trained and active lengths and the logical and physical batch sizes. An open output request stays open. The UI does not compact history automatically or retry on overflow.

The CPU allocates an initial KV block from the physical batch size. As tokens arrive it grows the allocation in llama.cpp alignment units. It transfers the live state with llama.cpp's serializer, verifies byte counts and sequence positions and retains the same memory handle for future batches. Growth needs memory for the old state, serialized data and new cache during the transfer. The model window is a logical limit. A wasm32 worker can exhaust memory before filling it. The harness does not promise that a million-token conversation fits on a given device.

### Browser admission

The [browser contract](prism/README.md#browser-contract) lives in the Prism API facet. It covers cache operations, downloads, imports, loading, generation and the browser benchmark. Open **Models → Runtime and load settings → Save diagnostics** for an operation's OpenTelemetry admission mask and any unmet requirements. Run `npm run prism:check` to check the guest and all facet masks locally. The Pages build runs the same checks before bundling.

### How weights reach the model

The [Prism MCP cost model](prism/README.md) separates storage, worker payloads and computation. The browser checks the [graph](prism/harness-model.json), [compiled guest and sandbox vectors](prism/emission.json) and [flow checkpoint](prism/flow.json) at startup. The model controls admission and scheduling. The portable guest decides transitions and credit. The [SIMD128 binding](prism/README.md#simd128-binding) uses Prism's published facet bits, reachability, policy tuples and κ comparisons in the browser and worker. No LexLean holo is included. The portable bridge imports generated Rust kernels from [vRAM](https://github.com/afflom/vRAM) and [vTensor](https://github.com/afflom/vTensor) at the revisions and source digests in [kernels.lock](tools/kernels.lock).

| Layer | Browser chat | Streaming benchmark |
| --- | --- | --- |
| Identity and storage | wllama owns the cached GGUF files. Prism checks UORC seals, labels and reconstructed bytes on local pack import. The [κ store](src/host/kappa-store.mjs) maps content addresses to immutable file views. Identical bytes share a ring entry across files and offsets. | The browser provider indexes tiles in IndexedDB, coalesces reads from OPFS slabs and can verify BLAKE3 on every load. Node uses memory slabs. |
| Scheduling | [Weight reader](src/host/weight-reader.mjs) splits worker requests into tiles. Credit-AIMD and the vRAM read window bound each wave. vRAM tracks occupied slots. | Credit-AIMD schedules synthetic or packed traces and records stalls, evictions and KV spill. |
| Memory | [RingArena](src/host/ring-arena.mjs) owns the WebAssembly memory. The [Rust bridge](src/lib.rs) asks vTensor for the address of each write and each requested subrange before the host copies bytes to the worker. | The same bridge can project pinned bytes. The signed projection and work count measure the harness, independent of language model quality. |
| Execution | [The worker integration](pages/weights.patch) routes asynchronous file reads through the ring. Initialization fails if the bridge is unavailable or delivers no bytes. wllama runs the CPU graph. | The benchmark reuses deterministic projections by address and checks admitted work against the WASM counter. Linux chat separately requires observed vTensor model and compute allocations. |

### Indexed CPU inference

The [GGUF planner](src/prism/paging.mjs) inspects the actual headers, including all shards. The [CPU patch](pages/paging.patch) binds eligible expert matrices and per-layer embedding tables to a virtual GGML buffer. The loader skips those payloads. At execution the CPU asks for each expert with a nonempty routing group or the embedding row selected by its index. A barrier protects the shared expert workspace until every compute thread finishes. The worker validates the UOR payload and its role, file, offset and length before copying the bytes into the graph.

The two default shards contain 124 indexed tensors totaling 16,368,946,176 bytes. The header estimate for the resident remainder plus one selected page is 2,174,869,824 bytes. This excludes the JS staging arena, context, temporary tensors and other worker memory. The whole backing file still occupies local storage. Throughput depends on the number of selected experts and the cost of reading and hashing the selected bytes.

#### Browser regression check

For a repeatable comparison, set `PAGING_FIXTURE` to a local copy of [stories260K.gguf](https://huggingface.co/ggml-org/models/resolve/main/tinyllamas/stories260K.gguf) when running the Pages build. The [test server](pages/check-inference.mjs) checks the input digest and constructs a synthetic four-expert version in memory with a 4,096-token window. It serves only the test assets on loopback and leaves the generated model out of the site.

```sh
PAGING_FIXTURE=/path/to/stories260K.gguf npm run pages:build
```

Open the printed loopback URL in a JSPI browser and look for **PASS**. The [comparison](pages/check-inference.html) checks the two-token sequence-removal probe in llama.cpp, requires routed reads during generation, checks for outstanding transfers, and compares prompt counts and greedy eight-token completions across the former 2,048-token boundary. Press Ctrl+C to close the test server. The fixture covers expert routing. Testing per-layer embedding rows also requires a model with that table, such as the default Qwen.

### OpenTelemetry

The [shared SDK](src/telemetry.mjs) instruments browser model operations, streaming and non-streaming inference, the native launcher and its chat check, and the benchmark's provider lifecycle. It measures operation durations, outcomes, bytes, time to first chunk and token counts when supplied by the engine. Spans use explicit parent contexts. The initialization span separates source bytes, unique bytes and bytes delivered. It also counts duplicate tiles, ring reads, hits and backpressure. The plan span reports indexed, resident and workspace bytes. The chat span reports the admitted token limit, selected expert and row reads, and transferred page bytes. Prompts, replies, URLs, local filenames and exception messages are excluded. The native server runs separately and handles its own chat traffic.

Browser diagnostics stay in memory by default. Open **Models → Runtime and load settings → Save diagnostics** to save the recent spans and cumulative metrics as JSON. `telemetry.historySize` controls the retained span count. Reloading clears the session. Keep `telemetry.endpoint` null for local use. To enable OTLP/HTTP JSON for a deployment, set it to a collector base URL supporting browser CORS. The SDK appends `/v1/traces` and `/v1/metrics`. Use HTTPS or a loopback collector. Never put credentials in public configuration. Node uses `OTEL_SERVICE_NAME` and `OTEL_EXPORTER_OTLP_ENDPOINT` when provided.

### Publishing from main

GitHub Pages serves `/ (root)` on `main`. The static entry point, `_app/`, icons, manifest and service worker are checked in. Keep `.nojekyll` so GitHub publishes the underscore-prefixed files. Rebuild with `npm ci` and `npm run pages:build` on Linux using Emscripten 4.0.20, CMake, Make, Node 22, Bash, curl, GNU tar, sha256sum, shasum, patch and rsync. Then run `npm test` and commit the generated assets together with the sources. No GitHub Actions build step is required.

[Build inputs](pages/build.sh) pin wllama 4.1.0, its matching llama.cpp checkout and its npm package by digest. The build recompiles the main WASM runtime with the paging patch and WebGPU disabled. [The integration patch](pages/browser.patch) uses the upstream chat-only UI, adds a file picker and [configurable startup flow](pages/startup.mjs), and scopes the service worker cache to this project. [Local import](src/packer/local-model.mjs) uses the harness's pack format. See [licenses](pages/licenses/). The downloadable models have their own licenses. No weights are distributed in this site.

## Native Linux and benchmark tools

Run [Llama Chat](https://github.com/ggml-org/llama.cpp/tree/9a080f44b503c64f66c84a6274b9d9ee5d5b09d5/tools/server) with the [vTensor GGML backend](https://github.com/afflom/vTensor). The unmodified `llama-server` serves the UI, loads the model, tokenizes prompts and generates replies. This repository stages the runtime, checks backend selection and handles optional UORC input.

| Task | Command | Execution |
| --- | --- | --- |
| Chat | `npm start -- --model /path/to/model.gguf` | Browser UI and local Linux inference |
| Verify inference | `npm run chat:check -- --model /path/to/model.gguf` | Short streaming completion, JSON result, automatic shutdown |
| Benchmark storage | `npm run serve` | Browser OPFS worker, RingArena and vTensor WASM |
| Compare workloads | `npm run sweep` | Node memory slabs, BLAKE3-sealed sweep receipt |

### Start native Llama Chat

Use Linux, Node.js 22 or later for the pinned Prism dependency, a compatible shared llama.cpp build, the vTensor plugin and a local GGUF with a tokenizer. Choose an instruction-tuned model for conversations. The synthetic benchmark fixture cannot generate text.

If you already have a staged runtime, point `VTENSOR_HOME` at its root. Otherwise follow [Build and stage the runtime](#build-and-stage-the-runtime) first.

```sh
npm ci
export VTENSOR_HOME="$HOME/.local/share/vtensor"
MODEL=/path/to/model.gguf
npm run chat:check -- --model "$MODEL"
npm start -- --model "$MODEL"
```

Open [Llama Chat](http://127.0.0.1:8080/) after the launcher reports readiness. Stop with Ctrl+C. The server runs offline with one slot and listens on loopback. Other local processes can access the API without a key. Use a trusted machine.

- `--runtime DIR` overrides `VTENSOR_HOME`. The default is `~/.local/share/vtensor`.
- The native launcher requests the GGUF context with fitting and context shifting disabled. `--port 8080`, `--alias NAME` and `--timeout 180` control the port, model ID and startup/check time limit in seconds. The default model ID is the input basename without the `.gguf` suffix.
- The OpenAI-compatible base URL is `http://127.0.0.1:8080/v1` for clients on the same host, including an existing Open WebUI server. A container has its own loopback interface. No second UI is required.
- `/health`, `/v1/models`, `/v1/chat/completions` and `/metrics` are stock llama.cpp endpoints.

### What the check proves

The launcher requires the child server to announce its own listening address and log vTensor model and compute buffer allocations. It then checks health, the Llama Chat page and model discovery. It stops on missing evidence, including a CPU-only fallback. A changed upstream log format may require updating the checks in [llama-server.mjs](src/host/llama-server.mjs).

`chat:check` also submits a short prompt with a three-token limit and requires generated text, a finish reason and the final SSE marker. Run `npm run --silent chat:check -- --model "$MODEL" > check.json` for machine-readable output. Server logs go to stderr. The result records observed buffers and server timings when available. This smoke test checks the integration. It does not certify every GGML operation, response quality or large-model performance.

### Build and stage the runtime

Skip this section if the runtime already contains `bin/llama-server`, `lib/libvtensor_backend.so` and `host-lib/` with matching shared libraries. Use the [vTensor build instructions](https://github.com/afflom/vTensor#run-vtensor-with-llamacpp-on-linux) for its SDK and ABI requirements. Build in the respective source trees. The harness Cargo manifest is for the separate WASM bridge.

For a compatible vTensor checkout targeting llama.cpp revision `9a080f44`, set `VTENSOR_SRC` and `LLAMA_SRC` to absolute checkout paths. Run these commands from the harness root.

```sh
(cd "$VTENSOR_SRC" && cargo build --locked --release -p vtensor-backend)
test "$(git -C "$LLAMA_SRC" rev-parse HEAD)" = 9a080f44b503c64f66c84a6274b9d9ee5d5b09d5 || exit 1
build="$LLAMA_SRC/build-vtensor-chat"
cmake -S "$LLAMA_SRC" -B "$build" -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_SHARED_LIBS=ON -DGGML_BACKEND_DL=ON -DGGML_NATIVE=OFF \
  -DLLAMA_BUILD_SERVER=ON -DLLAMA_USE_PREBUILT_UI=ON
cmake --build "$build" --config Release --target llama-server --parallel
npm run chat:install -- "$build/bin" \
  "${CARGO_TARGET_DIR:-$VTENSOR_SRC/target}/release/libvtensor_backend.so" \
  "$HOME/.local/share/vtensor"
```

The upstream prebuilt UI may require network access at build time. To build UI assets locally, use the [upstream build options](https://github.com/ggml-org/llama.cpp/blob/9a080f44b503c64f66c84a6274b9d9ee5d5b09d5/CMakeLists.txt) with `-DLLAMA_BUILD_UI=ON -DLLAMA_USE_PREBUILT_UI=OFF`.

The installer requires a new destination and leaves the source builds untouched. It excludes the reference CPU plugin because GGML scans the executable and working directories. The launcher sets `GGML_BACKEND_PATH` and `LD_LIBRARY_PATH` for the child process only. Use a new runtime directory to test a different build.

### Run native chat from UORC archives

For a supported GGUF under 2 GiB with enough RAM for the input and packed output, choose a new or empty directory outside the checkout.

```sh
PACKED="$HOME/models/my-model-uorc"
npm run pack:model -- "$MODEL" "$PACKED"
npm run chat:check -- --packed "$PACKED" --alias my-model
npm start -- --packed "$PACKED" --alias my-model
```

The packer writes sealed UORC v6 tensor bundles, the catalog and shard, plus two files needed for inference. `gguf-metadata.bin` preserves the header, tokenizer, padding and any other bytes outside tensor ranges. `gguf-layout.json` maps unpadded ranges to bundle objects and records bundle labels and the original GGUF's BLAKE3 digest. Older packs lacking these files must be regenerated from the original model.

The launcher checks the layout, each archive seal and label, and the reconstructed GGUF digest. It reads one archive at a time and writes a private temporary GGUF. Set `TMPDIR` to a volume with room for the full model. The launcher removes its temporary directory after shutdown, interruption or a failed check. Use trusted model sources and manifests. The digests check consistency with the supplied layout.

The existing in-memory packer supports F32, F16, BF16, Q4_0, Q8_0, Q4_K, Q5_K and Q6_K. Use direct `--model` for larger files or additional llama.cpp formats. Native inference reads the complete GGUF through llama.cpp. Browser chat uses the weight ring described above.

## Streaming benchmarks

```sh
npm test                 # Unit and integration tests without model downloads
npm run serve            # Browser benchmark on http://127.0.0.1:8787
npm run pack:synthetic   # Synthetic MoE Q8_0 GGUF v3 to dist/packed-sample
npm run sweep            # Node memory-slab results in dist/sweep-receipt.json
```

The [browser benchmark](web/index.html) uses a dedicated OPFS worker, IndexedDB, a WASM-backed ring and Credit-AIMD prefetching. It measures throughput, ring hit rate, stalls and KV spill. The [Node sweep](automation/operate.mjs) compares verification policies, ring sizes and seven vRAM workload classes. These are storage and projection measurements, separate from the server's token timings.

### Rebuild the portable bridge

Pages embeds `dist/harness.wasm` and the sealed SIMD128 admission package. Install Rust with the `wasm32-unknown-unknown` target and run `npm run build:wasm`. The [builder](tools/build-kernels.sh) verifies each pinned source digest. Use `VTENSOR_SRC` and `VRAM_SRC` for local checkouts. The published build used Rust 1.97.1. If a new build changes any κ, [refresh the graph and guest](prism/README.md#simd128-binding) before running `npm run pages:build` and `npm test`. The browser benchmark, the Node sweep and chat require the graph-bound bridge. The full Cargo workspace and `prism:verify-vram` require separate vendor trees.
