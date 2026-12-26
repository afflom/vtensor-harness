# Prism: Qwen Coder 4

[Open browser chat](https://afflom.github.io/vtensor-harness/) · [Download the Linux x86-64 API](https://github.com/afflom/vtensor-harness/releases/download/v0.6.1/prism-qwen-coder) · [SHA-256](https://github.com/afflom/vtensor-harness/releases/download/v0.6.1/prism-qwen-coder.sha256)

Both applications use the same [Qwen release manifest](prism/qwen.json), coding instructions and [Prism model](prism/harness-model.json). **Prism: Qwen Coder 4** is the application name. Its checkpoint is [Qwen4-35B-A3B, QMint QM-IQ3_S-1bitPLE](https://huggingface.co/qmint-ai/Qwen4-35B-A3B-GGUF/tree/31042fdb397e7edf2b49b8b0c43090049da62250/QM-IQ3_S-1bitPLE) with a coding prompt. There is no separate Coder fine-tune in this release.

## Browser

Open the page and choose **Download & start** once. Plan for 18.54 GB of local storage plus working memory. Verified cached weights load automatically on subsequent visits. The first visit may reload to establish cross-origin isolation through the Pages service worker. Use a secure browser with JSPI, SIMD128, relaxed SIMD, OPFS, workers and shared memory. The browser can run independently of the Linux API.

**Runtime** shows the checkpoint and local cache controls. Use **Save diagnostics** for local OpenTelemetry data. Chats stay in the browser. A browser cache belongs to its origin and is separate from the CLI data directory.

The app uses the established Llama Chat UI and wllama. GGML executes the browser graph in CPU WASM. The vTensor bridge handles addressed transfers through a vRAM ring. Indexed expert matrices and per-layer embedding rows are read on demand. The browser does not run the native Verdant provider. No WebGPU, alternate model, remote inference or compatibility runtime is selected.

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

A single active sequence owns the full 1,048,576-token window. Concurrent callers wait in arrival order. Disconnecting a queued caller cancels its turn. KV allocation grows with the live prefix. Addressability does not guarantee that a particular machine can allocate every context state. Allocation failures and excess requests surface as errors. There is no automatic prompt shortening, context shift or smaller-model retry. CPU inference on this checkpoint can be very slow.

## Repository agents

With the local API running and this checkout at the matching release, use Node 22 and run

```sh
npm ci
npm run agent -- --task "Review this context contract for missing edge cases." src/prism/context.mjs
```

The agent verifies the graph and weight identities against `/health`, reads only explicitly named tracked files, and streams a review through the local API. It sends complete files. Suggestions go to stdout and are never executed automatically. Run independent tasks as separate invocations. Use `--system` to provide a task-specific role and `--port` to select a different local port.

## Admission, cost and telemetry

The [Prism MCP](https://prism.uor.foundation/mcp) validates the twelve facets, compiles the portable guest and verifies the flow [checkpoint](prism/flow.json). Each client checks the [emission and replays](prism/emission.json) against the graph and sealed SIMD128 package locally. Requests and weights do not go to the modeling service. A missing required observation refuses the operation.

Shard lengths and BLAKE3 identities determine the ordered weight root. The browser binds immutable snapshots before resharding. Each indexed read must match the tensor role, stride and extent. Frames carry the payload address and a view address for the graph, file, position and role. Native vTensor uses mapped local files. The verified root binds every compute grant. Native page faults are handled by the OS and are not reported as browser ring transfers.

Several κ-addressed extents can share a vRAM slot. The reader only appends to unpinned slots with no reservations. Eviction removes every address in a slot. Whole-tile transfers carry their existing payload identity. The receiver hashes every frame independently. WASM workers park on the barrier generation while the producer waits for data. OpenTelemetry records per-request source bytes, reused address bytes, packed tiles and hits.

Both hosts derive the full-restore rule for hybrid sequences with no recurrent snapshots without decoding probe tokens. Native vTensor reuses a prepared input when Prism assigns consecutive experts the same activation address. Verdant defines the complete BF16 conversion table. At build time, the compiler specializes the generated grouped-product dispatcher for each known request tag. The lockfile, source checkout and original arithmetic stay intact. A dense fill can be performed in one operation when the certified literal has a uniform byte pattern and the entire extent matches the vTensor region.

Storage bytes, transported bytes and compute units have independent accounts. The i32 admission guest composes wide debits across limbs. The model declares the logical context. The runtime allocates physical resources as needed. Optional deployment budgets in [config.json](config.json) are explicit controls. The file cannot select a model or override context.

Both applications initialize OpenTelemetry before model acquisition. Spans include facet decisions, model traffic, inference lifetime and token usage. Prompt and reply contents are excluded. Export is opt-in through `telemetry.endpoint` in the browser or `OTEL_EXPORTER_OTLP_ENDPOINT` on Linux. The local API also exposes llama.cpp Prometheus metrics at `/metrics`.

## Build and verification

Use the root of `main` for GitHub Pages. The generated static files are committed alongside their sources. The executable and checksum belong to the corresponding GitHub release. Weights, intermediate builds and test logs stay outside Git.

```sh
npm ci
npm run prism:check
npm test
npm run serve
```

The preview serves the app at `http://127.0.0.1:8787/` and the synthetic streaming benchmark at `/web/index.html`. Use `npm run sweep` to regenerate the benchmark receipt. The packer and synthetic fixtures exercise storage and transport in isolation. They are not model import routes.

* **Prism** — A release change starts with the manifest and model, then requires a fresh MCP validation, WASM emission, replay vectors and verified flow. `tools/identify-qwen.mjs` takes a manifest and shard directory, verifies the publisher checksums and calculates the ordered root. Never relabel an existing receipt.
* **Portable kernels** — Install Rust with the wasm32-unknown-unknown target and run `npm run build:wasm`. The source revisions and digests are in [tools/kernels.lock](tools/kernels.lock). Changed identities require fresh admission.
* **Browser** — Install Emscripten 4.0.20, CMake, rsync and the standard Unix build tools. Run `npm run pages:build`. Set `PAGING_FIXTURE` to ggml-org/models tinyllamas/stories260K.gguf to run the independent CPU equivalence check in a browser. It compares paged and resident output across KV growth.
* **Linux** — Use the pinned [vTensor](https://github.com/afflom/vTensor) Rust toolchain and locked dependencies, CMake and a C++ compiler. Set `VTENSOR_SRC` to its checkout and `NODE_LICENSE` to the license file for the Node distribution used for SEA packaging. Run `npm run native:build`. The build checks the provider digest and the pinned upstream host archive. Find the two release files in `.local/`. A different toolchain can change the provider identity, which requires a new reviewed Prism binding.
