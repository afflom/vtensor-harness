# Prism

[Open browser chat](https://afflom.github.io/vtensor-harness/) · [Download the Linux x86-64 API](https://github.com/afflom/vtensor-harness/releases/download/v0.7.48/prism) · [SHA-256](https://github.com/afflom/vtensor-harness/releases/download/v0.7.48/prism.sha256)

**Ship the browser with the model.** [Build an offline bundle](prism/offline/README.md) directly from the pinned download stream, local checkpoint files or an existing verified image. To send it to another machine, [export one verified browser archive](prism/backing/README.md). The recipient needs no model host. Run `python3 start.py` inside the bundle and open its **model** folder in Prism. The launcher serves only the application. The browser performs inference locally.

**Run without a model download.** In [browser chat](https://afflom.github.io/vtensor-harness/), choose **Open Prism folder** and select the [browser package](prism/package-source/README.md) containing `prism.img`, `site/catalog.json` and `site/headers.bin`. The [local launcher](prism/image/README.md) can also serve the chat UI offline. The Pages site delivers the application separately from the 18.55 GB model image.

The package preserves the original model bytes. The browser can use it without either source GGUF shard. To check recovery of both shards without creating copies, run `node tools/image/check.mjs "$PACKAGE"` from this checkout. Keep the linked image immutable. A hard link shares its backing file and provides no independent backup.

[Concurrent browser verification](prism/pins/README.md) lets independent expert weights use the same SIMD verifier on separate workers. Across [eight matched Chromium runs](prism/pins/comparison.md), mean weight preparation fell from 25.81 to 21.26 seconds. Mean inference for 48 fresh positions and one generated token fell from 62.49 to 58.25 seconds. The candidate won three of four inference pairs under variable host load. Every run matched the reference scores.

[Browser operand ownership](prism/pins/README.md) transfers each tensor’s address table to the worker on first use. The worker resolves later expert selections locally. A fresh 48-position prompt required 120 page replies instead of 1,443, with identical reference scores. The [original comparison](https://github.com/afflom/vtensor-harness/blob/08e1b87/prism/pins/comparison.md) reports checkpoint traffic and elapsed time separately.

[Indexed embedding verification](prism/segments/README.md) removes 2.88 GB from mandatory browser startup checks. A fresh 48-position prompt verified 40.67 MB of selected groups. Paired local Chromium runs averaged 47.59 s from launch through one generated token, down from 52.06 s. This excludes model download and discovery.

[Browser activation](prism/boundaries/README.md) now groups complete adjacent tensors using the verified loader request. Both Chromium comparisons saved 189,248,748 source bytes across the same 658 requests. Nine inference cases matched the reference scores. Fresh prompt latency remains substantial.

[Linux v0.7.49 RC 21](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.21) shares [attention inputs](prism/factors/README.md) across heads and visible keys using the same numerical program as the browser. The [packaged index test](prism/scope/README.md) took 44.20 ms versus 53.33 ms for 11,880 keys. Single-key timing regressed. Both upgrade and restart restored all 87 saved positions.

[Activation measurements](prism/residence/README.md) connect the bound model graph to actual Linux and browser reads. The browser loaded the full token embedding table. The Linux verification experiment reduced copied bytes but showed no consistent latency benefit.

[Browser activation](prism/placement/README.md) passes each authorized fixed weight range directly to the model loader. In Chromium the same 658 frames required 744.7 MB fewer checkpoint reads and peak tracked transport buffers fell from 62.39 MB to 33.55 MB. These measurements cover loading. A [parallel verifier](prism/attest/README.md) was slower in both trial orders and remains outside the release.

[Sharing a new browser prompt](prism/components/README.md) lets compatible waiting requests reuse their exact prefix after an unrelated request. In both Chromium comparisons the worker evaluated 50 fresh positions instead of 98. All reported probabilities matched.

[Browser continuity after idle](prism/idle/README.md) keeps the last verified row address available after the queue empties. Across two Chromium comparisons the two compatible follow-ups evaluated 2 new positions instead of 51, with matching scores. The initial 48 positions still required evaluation.

[Browser request chains](prism/chain/README.md) let a waiting request supply the intermediate state needed by a longer continuation. In the three-request Chromium comparison, the browser evaluated 50 fresh positions instead of 99. The first input still accounted for 48 of those positions.

[Browser prefix scheduling](prism/prefix/README.md) can serve an already waiting token extension while its predecessor is still live. In two Chromium comparisons, three requests averaged 52.88 seconds together versus 75.03 seconds previously. The unrelated request waited 4.70 seconds longer on average. This result applies to explicit token inputs.

[Linux v0.7.49 RC 20](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.20) lends grouped activation blocks directly to projection workers. [Release checks](prism/borrow/README.md) found zero extra packed copies and recovered all 87 saved positions across the RC 19 upgrade. Concurrent requests finished sooner in this trial. Isolated decode was slower.

[Linux v0.7.49 RC 19](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.19) prepares exact input relationships while a shared predecessor is still computing. In the [active branch comparison](prism/dependencies/README.md), two independent consumers each reused 77 positions and evaluated 25 new ones. The three requests evaluated 127 fresh positions instead of 281. Each answer and score matched its independent control.

[Linux v0.7.49 RC 18](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.18) shares live prompt computation across compatible waiting requests with independent samplers. The [two-sampler comparison](prism/rows/README.md) evaluated 48 fresh positions instead of 96. Both samples matched their uncached scores, finishing in 18.54 seconds together versus 27.91 seconds on RC 17 in one trial.

[Linux v0.7.49 RC 17](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.17) prepares eligible conversation state during service reload. In the [restart experiment](prism/witness/README.md), the service verified 134.55 MB before readiness and reused the proof for the next request. It still loaded the saved state and evaluated 25 new positions. The Linux service needs private storage that supports read leases.

[Browser row sharing](prism/access/README.md) lets pending samplers use a verified row before another generation advances recurrent state. In the reverse-order Chromium comparison three concurrent requests took 40.14 seconds together versus 67.77 seconds in the previous order. The provider evaluated 48 prompt positions instead of 96. The initial prompt still took about 38 seconds.

[Browser execution](prism/successors/README.md) prepares pending requests while the worker runs and lets independent samplers use a compatible numerical row before an extension displaces it. In two Chromium comparisons with a 48-position prompt, the three requests averaged 49.55 seconds after activation versus 77.49 seconds in the earlier serial order. The second sampler skipped all 48 positions. Fresh prompts still require evaluation.

[Linux v0.7.49 RC 16](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.16) lets a live successor proceed once its worker has exported the state. Independent workers wait for proof when they need that state. The [publication and reload tests](prism/overlap/README.md) cover independent cancellation, shared writes and continuation across a change of executable.

[Linux v0.7.49 RC 15](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.15) lets independent workers branch from the same settled numerical state. In the [two-consumer trial](prism/cohort/README.md), both workers reused 77 positions and evaluated 25 new positions each. Both answers and their reported token scores matched fresh runs. The browser build is unchanged.

[Linux v0.7.49 RC 14](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.14) and browser chat verify independent checkpoint extents concurrently. The [matched launch and inference trials](prism/activation/README.md) separate verification, readiness and uncached delivery. The numerical kernels are unchanged.

[Linux v0.7.49 RC 13](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.13) and browser chat now derive their expert addresses from [one verified checkpoint dictionary](prism/continuous/README.md). The Linux launcher separates diagnostics from workspace receipts and waits for both before serving requests. The browser reuses transport addresses within the same live tensor span. Fresh activations can still require substantial weight reads.

[Linux v0.7.49 RC 12](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.12) and browser chat share [exact partial sums derived from the operand domain](prism/subwords/README.md). Paired Chromium requests took 8.4% less time. Linux row tests improved, while the recorded full Linux requests took longer than in RC 11. The [Neon and Prism review skill](.agents/skills/prism-host-performance/SKILL.md) compares paired trials, including replay, fresh inference and concurrent demand.

The [routed demand study](prism/demand/README.md) compares concurrent and isolated Linux requests in both orders and checks browser reads against the same ordered operands. The slower browser candidate remains outside the deployed application.

[Prerelease v0.7.48](https://github.com/afflom/vtensor-harness/releases/tag/v0.7.48) includes [evaluation results](prism/acceptance.md) for the browser, local API and independent graph executor.

Compare two published versions from a checkout with dependencies installed (`npm ci`) and both tags available.

```sh
git fetch origin --tags
node tools/compare-releases.mjs v0.7.25 v0.7.48
```

The [comparison](tools/compare-releases.mjs) reads recorded trials from Git. Omit the second tag to check the working tree before release. It checks the checkpoint, package and application identities within each build, excludes cached prompts and omits comparisons where the workload or answer changed. Separate graph measurements require matching numerical receipts and measurement scope. Elapsed times include verification of outputs. These are individual observations under varying load.

## Conversation continuity

When a caller changes, the native provider asks the private worker to retire the previous sequence and checks its receipt before dispatch. A failed or interrupted operation also requires confirmation before reuse. The incoming caller controls its own checkpoint consent. A matching identity alone never authorizes a prefix match. The worker compares the actual template tokens and verifies the usable numerical state.

Each caller starts with its own history. When a caller returns, Prism can restore a compatible checkpoint from its earlier work. A change of credential, project, organization, end user or prompt-cache partition prevents reuse across that boundary. The [two-caller trial](prism/authority-trial.json) checks isolation. The [worker replacement trial](prism/lane-recovery.json) checks restoration. The [branch trial](prism/prefill.json) covers a shared prefix with tools and a changed user turn.

## Runtime and models

[Prism](prism/runtime.md) resolves computations against available operations, authorization, resource lifetimes and verification obligations. The [application contract](prism/harness-model.json) supplies the browser and Linux API with a shared identity and download target.

These builds currently ship one [checkpoint manifest](prism/qwen.json) for [Qwen4-35B-A3B, QMint QM-IQ3_S-1bitPLE](https://huggingface.co/qmint-ai/Qwen4-35B-A3B-GGUF/tree/31042fdb397e7edf2b49b8b0c43090049da62250/QM-IQ3_S-1bitPLE) with a coding prompt. The runtime also supports independent architecture work such as the [Muse Glimmer import](prism/muse/README.md).

## Evaluate the portable decoder

[Download the decoder](https://github.com/afflom/vtensor-harness/releases/download/decoder-v0.7.48/prism-decoder-0.7.48.tar.gz) · [Checksum](https://github.com/afflom/vtensor-harness/releases/download/decoder-v0.7.48/prism-decoder-0.7.48.tar.gz.sha256) · [Evidence and setup](decoder/README.md)

The decoder release contains a raw text CLI and a browser-target module. It uses the same local Qwen shards as the service. Service updates follow the Linux releases. The decoder has its own verified dependency graph and download. Its multi-turn tests run under Node. The [signed projection guest](decoder/prism/rank-projection.md) adapts to measured demand and shares prepared weight views between compatible executions. The [selection schedule](decoder/prism/attention.md) skips unused index queries and preserves pooled history. The [attention measurements](decoder/prism/normalized-attention.md) cover shared workspace, output lifetimes and exact rounding. The [layer comparison](decoder/prism/relations.md) covers Qwen and Muse under alternate execution orders. The [operand handoff experiment](decoder/prism/operand-handoff.md) measures continuation across different projection programs.

With both download files in the current directory, run

```sh
sha256sum -c prism-decoder-0.7.48.tar.gz.sha256
tar -xzf prism-decoder-0.7.48.tar.gz
cd prism-decoder
npm ci
npm run verify
printf 'def cube(x):\n    return' | npm run --silent complete -- --line
```

To reproduce the package in a clean checkout, install the root dependencies with `npm ci` and run `bash tools/package-decoder.sh "$EMPTY_DIRECTORY"`. It assembles the declared sources, reproduces the browser module, extracts the archive and runs the decoder checks on that copy.

## Browser

Open the page and choose **Download & start** once. Plan for 18.54 GB of local storage plus working memory. Verified cached weights load automatically on subsequent visits. The first visit may reload to establish cross-origin isolation through the Pages service worker. Use a secure browser with JSPI, SIMD128, relaxed SIMD, OPFS, workers and shared memory. The browser can run independently of the Linux API.

**Runtime** shows the checkpoint and local cache controls. Use **Save diagnostics** for local OpenTelemetry data. Chats stay in the browser. A browser cache belongs to its origin and is separate from the CLI data directory.

The app uses the established Llama Chat UI and wllama. GGML executes the browser graph in CPU WASM. The vTensor bridge transfers fixed weights and requested per-layer embedding rows through a vRAM ring. The worker reads selected experts directly from the local checkpoint. The browser links the pinned vTensor activation interpreter and Verdant binary32 evaluators into its CPU module. Other graph operations run in the patched GGML browser backend. No WebGPU, alternate model, remote inference or compatibility runtime is selected.

## Run Prism as a Linux service

For an always-available local API, use the [systemd user service](native/systemd/prism.service). It installs the executable from [GitHub Releases](https://github.com/afflom/vtensor-harness/releases) and checks for updates every five minutes. Use your normal account. The API listens on `127.0.0.1:8080`. Stop any foreground instance using that port first.

If you already run an older version, [migrate it first](#upgrading-an-earlier-installation).

You need Linux x86-64, a systemd user manager, Git, curl, Python 3.11 or later, glibc 2.38 and libstdc++ with GLIBCXX_3.4.32 or newer. Allow 18.54 GB for the checkpoint plus space for the executable, downloads and working memory. The installer verifies the runtime and acquires the model on first install. No local compilation or Node installation is needed.

```sh
git clone https://github.com/afflom/vtensor-harness.git
cd vtensor-harness
bash native/systemd/install.sh
loginctl enable-linger "$USER"
```

If you already have the repository, run the last two commands from its root. Lingering lets the user manager start at boot and continue after logout. Your operating system may require administrator approval for that setting.

### Upgrading an earlier installation

The executable, service and API alias are now `prism`. The old updater only recognizes assets under the previous name. Before running the installer, wait for the old API to become idle. Disable its timer and service and reuse the existing model directory. From a checkout with the previous service tag available, run the following once if the destination is unused.

```sh
old=$(git show v0.7.25:package.json | python3 -c 'import json,sys; print(json.load(sys.stdin)["name"])')
data=${XDG_DATA_HOME:-"$HOME/.local/share"}
test -n "$old" && test -d "$data/$old" && test ! -e "$data/prism" &&
  systemctl --user disable --now "$old-update.timer" "$old.service" &&
  mv -T -n "$data/$old" "$data/prism"
```

Run the installer above and update clients to use `prism`. OpenCode uses `prism/prism` for the provider and model. Start a new conversation after updating its configuration.

### Check readiness

```sh
systemctl --user status prism.service --no-pager
journalctl --user -u prism.service -n 30 --no-pager
curl -fsS http://127.0.0.1:8080/health
curl -fsS http://127.0.0.1:8080/v1/models
```

Systemd can report an active process while the checkpoint is still being verified. Wait for the ready message and an HTTP 200 health response before sending requests. Check `context` and `trainedContext` for the full model window. The health response also reports `busy`, `queued` and `modelKappa`. Use `http://127.0.0.1:8080/v1` as your client’s base URL and `prism` as its model.

### Codex

**Compatibility in v0.7.48**. Prism accepts streamed WebSocket requests and checks proposed function arguments against their declared schemas. The harness retains control of tool execution. Hosted web search is still unavailable, so clients that require it cannot complete requests. Keep the full tool inventory and permission policy intact when testing.

The unmodified Codex client requested hosted web search in the v0.7.44 [client trial](prism/acceptance.md). Prism rejected the unsupported tool before generation. A successful function round trip through the Responses API covers a narrower case.

Prism serves the Responses API directly. The client and Prism use the same loopback address as Chat Completions. Start the service first. In a checkout with dependencies installed, these commands create a dedicated profile and model catalog. The shell refuses to overwrite existing files. If the profile already exists, merge the generated values into that profile and keep the existing permissions, provider entries and feature settings.

```sh
mkdir -p ~/.local/share/codex-prism ~/.codex
( set -C
  node tools/codex.mjs catalog > ~/.local/share/codex-prism/prism-model.json &&
  node tools/codex.mjs profile > ~/.codex/prism.config.toml
)
codex exec -p prism 'Give a Python expression for the square of x.'
```

Use `codex -p prism` for the interactive client. The generator checks the running service and reads its context length, modalities and reasoning levels. The catalog uses Codex’s unified shell interface. The client retains its sandbox and approval policy. The generated profile leaves skill, app, plugin and MCP choices to the host. Codex sends its environment, instructions and tool schemas even for short prompts. Check `/health` for the actual prompt size. A running service can take minutes to process a fresh repository context.

After a successful direct turn, an installation with the old local adapter can retire its dedicated socket and service using `systemctl --user disable --now codex-prism.socket` followed by `systemctl --user stop codex-prism.service`. Preserve the model catalog referenced by the profile. The updater manages only the Prism executable.

### Use Prism in OpenCode

Start the service and wait for its [health check](#check-readiness). OpenCode selects the agent and model separately. The **prism** agent uses the same local provider and accepts function tools. The generated configuration asks for authorization before running a tool. Preserve any existing permission rules when merging. OpenCode can send the complete tool inventory even for a greeting. On our host a one-line request carried 8,890 positions. Inspect `progress.total` and `progress.cache` in `/health` to distinguish full input from fresh evaluation.

Run `node tools/opencode.mjs` in a checkout with dependencies installed. Merge the printed entries into `~/.config/opencode/opencode.jsonc`, preserving other providers and agents. The top-level `default_agent` and `model` entries set Prism as the default for new chats. The helper reads the window, model, prompt, capabilities and local API address from the harness.

```sh
opencode reload
opencode models | grep prism
opencode debug agents | grep prism
opencode run --title 'Python squares' 'Give the Python expression for the square of x.'
```

Give the session a title when starting a new CLI conversation. In the [local OpenCode check](prism/acceptance.md), the untitled session sent an additional request before the first visible reply. A title let the local provider start on the user request immediately. The desktop GUI may behave differently.

Open a **new chat** after reloading. An existing Build conversation can retain its agent and retry a cancelled request. Stop that request from the conversation before switching. Check for **prism** and **Prism** in the picker. OpenCode executes authorized tools and supplies their results on the next turn.

Both chat hosts request a direct answer when the client leaves reasoning unspecified. Explicit reasoning selections still apply. Progress and reasoning tokens are tracked separately from the first visible answer. There is no new output or context limit.

### Track a long request

Each running sequence reports Linux worker activity in `computation.activity`. Compare successive `userTicks`, `systemTicks`, `majorFaults`, `readBytes` and `writtenBytes` while the first graph is still running. These are process counters relative to this lease. They cannot establish token completion. A tool call can also stream arguments for a long time before the client can ask for approval.

On streamed Chat requests Prism sends `[DONE]` after the provider joins the completed graph and retains any authorized continuation. Disconnecting before settlement cancels an unshared evaluation.

```sh
curl -fsS http://127.0.0.1:8080/health
curl -fsS http://127.0.0.1:8080/metrics
```

The native provider gives each independent sequence a full model window. `sequences` lists active evaluations and their progress. `queued` counts demands waiting for capacity. The first worker preserves its live history. While it is busy, Prism can admit additional workers on private sockets using the verified runtime and the same memory-mapped weights. The OS shares file-backed pages. Each worker owns its own KV, recurrent state, prepared coefficient buffers and cancellation barrier.

The scheduler checks CPU availability, cgroup limits, available host memory, outstanding workspace reservations and observed private memory before admitting another worker. For required workspace it estimates reclaimable clean inactive file pages separately in each constrained cgroup, keeping the estimate within host availability. Optional prepared ranks still use the full cgroup charge. It passes the available workspace grant to the native graph allocator, which computes a physical microbatch that fits. Before an additional worker exits, it offers its settled sequence to the provider. The primary worker offers its state before displacement. The provider prices retention by measured evaluation time per allocated block when available space is scarce. An interrupted evaluation cannot publish a successor. A constrained provider can still queue clients.

The provider divides its compute threads across ready sequences. A worker acknowledges a smaller grant only after its current operation has finished. Extra threads become available for the next operation when another sequence exits. The top-level `workers` field of `/health` describes the pool. Each entry in `sequences` reports its assigned `workers`, with zero during startup and release. OpenTelemetry records widths in `vtensor.provider.team.width` and handoff time in `vtensor.provider.team.transition`. These grants apply to numerical execution. They exclude idle threads, HTTP handlers and the control channel.

Check `computation.activity` on successive health requests to see worker activity inside a graph. `userTicks` and `systemTicks` count aggregate process CPU ticks since admission. Divide by `getconf CLK_TCK` for CPU seconds. `majorFaults`, `readBytes` and `writtenBytes` report kernel charges. These include work such as checkpoint transport. None of these counters establish a completed token. OpenTelemetry records increments through `vtensor.worker.cpu`, `vtensor.worker.io` and `vtensor.worker.major_faults` at observation and release.

During a request, run `python3 tools/observe-service.py 1` from a checkout to sample the Linux user service once a second until idle. The interval controls observation only. `service.cpuMicros` includes temporary workers even after exit. `service.chargedBytes` measures memory charged to the service cgroup. `pssBytes` apportions shared mapped pages among their users. These memory figures overlap and should be compared separately. `departedDuringSample` flags partial process snapshots. Per-process I/O counters cover only workers present at sampling time.

For Responses requests with explicit zero temperature and no tools, clients with the same authority and identical lowered model input can join an active evaluation until its first output. Each receives its own response ID, validation, storage decision and delivery. Disconnecting one reader preserves the computation for the others. The standalone Pages application runs on its browser provider and does not submit requests to the local service.

For the first running sequence, `progress` reports the provider’s total, cached and processed prompt positions at batch boundaries. It is null before the first progress frame and after release. A long batch can leave the counts unchanged while computation continues. Check each active sequence’s `computation.graphs` and `quietMs` for completed graph work and the time since the latest receipt. A single long graph can leave both the token and graph counters unchanged. `operatorNs` and `waitNs` aggregate worker time separately. Use `elapsedMs` for wall time. `compiled` and `reused` count schedules. The `input` field separates instruction, tool and history bytes and reports template and message overlap. Shared bytes describe protocol preparation. Only `progress.cache` or the final usage counters establish numerical reuse. Progress frames contain no generated text. OpenTelemetry records progress separately from the first visible text.

Cancelling a waiting request removes it from the queue. Cancelling the last active reader revokes its computation at a tensor operation boundary. The worker clears incomplete recurrent state and cached keys, values and logits before reusing the slot. Avoid submitting the same request repeatedly while it is working.

Check `providerState` before starting another job. `Running` means the worker owns a request. During `Draining` that worker waits for private processing and deferred counts to reach zero. `Ready` means the slot is available. If the primary worker cannot confirm release, health returns HTTP 503. Check the journal and restart the service with `systemctl --user restart prism.service` after accounting for any pending requests.

The Linux runtime retains verified gate, up and down projections by expert. Gate and up can share a resolved plan across prompt positions. Down depends on their transformed output. A new route can borrow individual experts. The provider prices preparation on observed returns and updates the cost of another source read at each graph boundary. [Projection measurements](prism/lifetime.md) expose plan reuse, source hints, and prepared ranks via `vtensor.projection.count`, `vtensor.projection.duration`, and `vtensor.projection.volume`. The `vtensor.provider.memory` gauges separate the current grant, live rank bytes and peak payload. Borrowed source bytes measure logical spans served from existing ranks. Physical disk traffic requires host I/O measurements.

The native service sends phase durations and execution counts to OpenTelemetry as `vtensor.provider.duration` and `vtensor.provider.decisions`. The [provider measurements](prism/verification.md#provider-lifetime-and-cancellation) explain overlaps between phases. The HTTP metrics endpoint exposes the private server’s counters.

### Updates and logs

```sh
systemctl --user list-timers prism-update.timer
systemctl --user start prism-update.service
journalctl --user -u prism-update.service -n 20 --no-pager
"$HOME/.local/bin/prism" --version
```

The second command checks immediately. The [updater](native/systemd/update.py) selects the highest published `vMAJOR.MINOR.PATCH` release with both assets, including prereleases. Drafts and incomplete uploads are excluded. It checks GitHub’s asset digests, the SHA-256 file, the binary version and the embedded runtime before replacing the installed file atomically. A failed check leaves the installed executable in place. It never downgrades. A busy API keeps serving the running version until an idle check. During the subsequent restart the API is unavailable while the new process verifies the model. Compare the health response’s model identity with `--version` to confirm activation.

The timer updates the binary. To refresh the service files themselves, run `git pull --ff-only` and rerun the installer. Systemd restarts an unexpectedly exited process. The timer checks for a cancelled batch still occupying the private provider while the public queue is idle. It requests a graceful reload if the two disagree and the API remains idle. This check has no generation time limit. For a planned change, use `systemctl --user reload prism.service` once idle. A manual stop stays stopped until the next start or login manager startup.

### Continue a conversation across updates

For v0.7.48, rerun the installer once to update the systemd unit on existing installations. The binary updater alone cannot install the new restart behavior. A graceful reload or managed restart lets the service offer settled sequences to compatible replacement workers. Send a chat, wait for idle, run the following command, wait for readiness and send a follow-up including the conversation history.

```sh
systemctl --user reload prism.service
```

The service keeps sensitive, unencrypted token IDs and numerical history under `$XDG_RUNTIME_DIR/prism/sequences-PORT` with owner-only directory permissions. Keep this directory private. The API exposes no slot or file endpoint. Prism checks the caller, template, model, runtime, payload digest and exact token prefix. It compares eligible saved boundaries with the live sequence and prefers the longest usable prefix. Stored Responses histories have a separate lifecycle under `$XDG_RUNTIME_DIR/prism-handoff-PORT/responses`.

Streaming Chat emits text as it arrives. The final `[DONE]` marker follows verification, private worker idle confirmation and settlement of the eligible sequence claim. The [streamed and nonstreamed restart trials](prism/handoff.json) check that an immediate disconnect at that marker preserves the same recoverable prefix. Disconnecting before the marker can cancel the request. Recovery still depends on checkpoint consent, available capacity and compatibility.

A normal service stop clears the sequence directory. A crash can lose work still in a worker. The foreground CLI shares sequences only within its process lifetime. A browser tab runs separately. Incompatible snapshots, including legacy single-slot transfers, cannot be restored. See the [restart checks](prism/restart.md) for the native encoding and separate graph representation.

### Disable or remove the service

```sh
systemctl --user disable --now prism-update.timer
systemctl --user stop prism-update.service
systemctl --user disable --now prism.service
```

To uninstall after disabling, remove `~/.local/bin/prism`, `~/.local/lib/prism/update.py`, `~/.local/lib/prism/release.json` and the three matching unit files under `~/.config/systemd/user/`. Run `systemctl --user daemon-reload`. The model cache is separate and can be kept for future use. Lingering is shared by all services for your account.

## Local inference API

Download the executable and checksum into the same directory outside the checkout. On Linux x86-64 run

```sh
sha256sum -c prism.sha256
chmod +x prism
./prism
```

The executable embeds the launcher, private llama.cpp host, vTensor provider and license notices. The published build requires glibc 2.38 and libstdc++ with GLIBCXX_3.4.32 or newer. No Node installation is needed. It downloads the two verified shards on first use under `$XDG_DATA_HOME/prism`, or `~/.local/share/prism` when unset. Interrupted downloads resume only with an exact range response. An existing file with a mismatched identity stops startup.

Use `--port PORT` to choose another loopback port, `--verify` to acquire and verify the package and weights without starting inference, `--version` for the admitted graph identity, or `--licenses` for notices.

```sh
curl -fsS http://127.0.0.1:8080/health
curl -fsS http://127.0.0.1:8080/v1/models
curl -N http://127.0.0.1:8080/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"prism","messages":[{"role":"user","content":"Explain this expression: a ?? b"}],"stream":true}'
```

The OpenAI-compatible chat route accepts JSON and SSE. Omit the output limit for generation until model end or the context boundary. An explicit system or developer message takes precedence over the coding prompt. The host uses a private Unix socket. The API binds to loopback, has no login and must remain private. Only vTensor is packaged as a GGML compute provider.

Each active sequence owns the full 1,048,576-token window. The chat template, prompt and generated tokens share that space. Leave at least one position for the reply. Waiting clients receive released capacity in arrival order, subject to shared demand and eligibility. Disconnecting a queued caller cancels its turn. On Linux, vTensor reserves virtual addresses for the model window. Writes commit physical pages and zeroing a complete private allocation discards its pages. Browser context growth extends the logical range without moving previous cells. Keys, values, indices and executable weight leaves compete for the same available heap after graph buffers, CPU scratch and sampler space are charged. The worker reserves contiguous intervals for missing expert weights before reading them. Resident operands are passed by address. Reacquiring a verified immutable slice from the same activation preserves its proof. The worker stores displaced bytes in origin-private storage and verifies each extent as it returns. Recurrent state stays live. An exact attention selection can cross any number of extents without copying the selected rows into a second buffer.

The 25 GiB logical KV and index layout can require about that much additional browser storage at full length, beyond the checkpoint. The worker checks origin quota at each extension. Graph planning includes scores, masks and reusable intermediate buffers. The browser also prices CPU scratch. Smaller physical batches process the same input in order. Insufficient capacity or unverifiable storage fails the operation without shortening the prompt. This does not guarantee a full-length run on a particular machine. Browser process overhead and physical RAM pressure are separate from storage quota and Wasm address capacity. See the [memory audit](prism/lifetime.md).

When the next prompt exactly matches the evaluated tokens still in the provider, both hosts sample from the live output row with the new request’s settings. An extension evaluates only the new suffix. The provider drops the row before changing the sequence. An earlier turn may already have advanced past your prompt, so repeating a chat message can still require prefill. The [verification results](prism/verification.md) separate this case from generation of new tokens.

Both hosts execute the target network directly. The GGUF headers identify the prediction block. Prism verifies its addresses alongside the main network and reports the partition in OpenTelemetry and at `/health`. Only active experts reserve worker space. There is one model context and one sampler per request.

When log probabilities are requested, the host keeps only the requested alternatives and the sampled token. Repeated requests reuse the normalization sum for the live row. A new decode, clear or restore invalidates it.

### Responses and tools

The [Open Responses](https://www.openresponses.org/specification) endpoint shares the native worker and sequence grant with Chat Completions. Inspect `GET /v1/models/prism` for the current capabilities. This deployment accepts text and function tools. It has no image encoder, hosted tools, background jobs or automatic context truncation.

```sh
curl -N http://127.0.0.1:8080/v1/responses \
  -H 'Content-Type: application/json' \
  -d '{"model":"prism","input":"Write a JavaScript identity function.","stream":true}'
```

- Use JSON, SSE or a WebSocket at `ws://127.0.0.1:8080/v1/responses`. Send a `response.create` event on the socket. Streaming distinguishes generated text, reasoning, function arguments, completion, cancellation, failure and incomplete output. A keepalive during prefill carries no generated content.
- Responses accepts function definitions in `tools` and a selection in `tool_choice`. Execute only authorized calls in the client. Return the original `call_id` with a `function_call_output`. Chat Completions uses the nested `function` form and the `tool` role. The [round-trip trial](tools/check-responses.mjs) implements a single UTF-8 length tool in the client.
- Responses accepts a JSON Schema under `text.format`. Chat uses `response_format`. The worker constrains generation. Responses additionally checks generated arguments and structured results before publishing completion. A syntactically complete prefix never terminates a generation.
- Send `store:true` to keep a response for later use with `previous_response_id`. Instructions apply to the current request. Supply the tool definitions required for each new turn. Without storage, send the full history on HTTP. A live WebSocket also supports a connection-local previous response. An unsuccessful continuation consumes that temporary reference.
- Retrieve or delete a stored response at `/v1/responses/{id}`. Cancel live work with `POST /v1/responses/{id}/cancel` or disconnect. Each caller can cancel independently. When the last subscriber leaves, the provider requests cancellation and waits for the worker to return to idle before reusing that sequence.
- Compatible Chat and Responses streams can [share one evaluation](prism/stream-sharing.json) during prompt processing. The authority, ordered messages, template and generation controls must match. Greedy requests with identical enabled tools can also join. Call IDs, argument verification, permission checks and tool results belong to each client. Custom sampling programs run independently. A new subscriber can receive the latest prompt progress observation. Generated text, reasoning or a tool call closes admission to that stream.
- `POST /v1/responses/compact` returns authenticated lossless compressed history. The restored history still uses its full token count. This operation does no inference. Reopening a stored conversation and reusing numerical state are independent operations.

Stored history is encrypted under a private user-runtime key and bound to the checkpoint, authorization header, project and organization. Keep the same headers when resuming. This scopes records on a trusted local machine. It does not authenticate callers to the API. The user service keeps explicitly stored history across compatible process replacements until deletion or loss of the user runtime directory. Foreground storage lasts for the process. Ordinary Chat requests create no response files.

With prompt caching allowed, native inference can preserve the recurrent state at an already evaluated batch boundary before a user turn. When no message spans are available, the last boundary before the terminal input batch is eligible. This does not change the first evaluation order or split a short prompt. The state belongs to the exact authorized token prefix. A later divergence can also establish a more precise checkpoint. It prices the unevaluated prefix against measured preparation and restoration times and checks live host and cgroup headroom before publication. The worker validates the token prefix again before restoring it. The browser and portable decoder price delayed expert returns, occupancy, competing demand and restoration independently from arithmetic. See [release evidence](prism/acceptance.md) for measured scope.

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
{"id":"shape","task":"Return a JSON object with one key named language and the language used for a .rs file.","response_format":{"type":"json_object"}}
{"id":"cost","task":"Check how cached input is charged.","files":["src/prism/grant.mjs"]}
TASKS
```

The explicit `json_object` request asks the model backend for constrained generation. The agent checks the entire object after the normal stop and refuses malformed or incomplete results. Only that format is verified. A valid object can contain an incorrect answer. Open-ended tasks leave semantic correctness unverified and their stream receipts report `Completed`.

The process reads each task in turn. After a successful stream it emits `id`, `modelKappa`, `providerKappa`, `inputKappa`, `receiptKappa`, `content`, `usage`, `fulfillment`, `reused` and `work`. A second task with the same verified input can reuse the completed greedy answer even if its ID changes. The runner checks the active provider and reads the requested files again before lookup. A change in file contents, instructions, weights or provider changes the input address. `usage` describes the original receipt. `work` counts newly evaluated prompt and generated positions, both zero on replay. The local API retains compressed, verified streams across agent processes. It charges the original prompt and generated tokens against one model window of history, evicting least recently used records whole. Restarting the API clears this history. Ordinary chat requests stay outside this history. The agent checks the original receipt against the replayed stream before releasing text. A failed task stops the run. Keep pipeline definitions trusted because they select local files. Task responses are data. The runner never executes them. The local model has no hosted token fee. Each job uses local compute and memory, and long prompts can take considerable time.

## Admission, cost and telemetry

The [Prism MCP](https://prism.uor.foundation/mcp) validates the twelve facets, compiles the portable guest and verifies the flow [checkpoint](prism/flow.json). Each client checks the [emission and replays](prism/emission.json) against the graph and sealed SIMD128 package locally. Requests and weights do not go to the modeling service. A missing required observation refuses the operation.

The browser runs the upstream BLAKE3 implementation compiled to SIMD128. The [isolated verifier](prism/verifier.json) ships with its own measured memory geometry. To reproduce it with Emscripten 4.0.20, run `bash pages/verifier/build.sh /absolute/path/to/blake3-1.8.9.crate` against the Cargo archive. The build checks the archive digest and compares the resulting program with Prism before writing it. Run `node tools/check-verifier.mjs | cmp - prism/verifier.json` to check the committed artifact.

Shard lengths and BLAKE3 identities determine the ordered weight root. The browser authenticates the header and fixed regions of immutable snapshots before resharding. The [expert catalog](prism/experts.json) binds each deferred matrix to a tensor, shard position, stride and payload address. A selected expert must match its published address before the worker writes it into GGML memory. Each indexed read must match the tensor role, stride and extent. Frames carry the payload address and a view address for the graph, file, position and role. Native vTensor uses mapped local files. The verified root binds every compute grant. Native page faults are handled by the OS and are not reported as browser ring transfers.

Each active expert tensor grants the worker one immutable Blob slice. The worker verifies each missing expert against the catalog, installs the encoded bytes once and gives GGML an ordered table of addresses. Different views can borrow the same payload. A resident hit writes only its address. Embedding rows use the same mechanism after ring verification.

The [residency planner](src/prism/residency.mjs) pins live operands through the consumer barrier. It prices future reads from the remaining expert route and selected attention runs. An unmeasured transfer remains a separate obligation. Among plans that minimize those obligations, it minimizes measured transfer time and breaks ties by deferring the nearest upcoming use. Prior hit counts have no weight. This plan covers the dependencies already disclosed by the graph. Generated tokens can introduce new dependencies. OpenTelemetry separates source reads, executable installations, address-table writes, logical operand volume and KV traffic. See the [lifetime measurements](prism/lifetime.md).

Both hosts derive the full-restore rule for hybrid sequences with no recurrent snapshots without decoding probe tokens. Native vTensor groups certified operand addresses within a matrix operation, prepares distinct activations once and scatters results in visit order. Distinct input addresses are prepared in parallel. Dense rows and signed Verdant codebook vectors are shared across the active lanes of a row segment. The indexer skips masked products and each attention query retains its own ordered reduction. The x86-64 SIMD product derives its lane count from Verdant and the vector type. A compile-time bound covers every signed integer partial sum. Floating-point reductions retain Verdant’s ordering.

Storage bytes, transported bytes and compute units have independent accounts. The i32 admission guest composes wide debits across limbs. Admission reserves output credit. The first accepted response confirms delivery. Completion requires a terminal choice, validated usage and confirmation of outstanding views. Cancellation and failure use separate transitions. A receipt distinguishes reported input, cache and generated tokens from reserved output. The model declares the logical context. The runtime allocates physical resources as needed. Optional deployment budgets in [config.json](config.json) are explicit controls. The file cannot select a model or override context.

Both applications initialize OpenTelemetry before model acquisition. Spans include facet decisions, model traffic, inference lifetime and token usage. Prompt and reply contents are excluded. Export is opt-in through `telemetry.endpoint` in the browser or `OTEL_EXPORTER_OTLP_ENDPOINT` on Linux. The local API also exposes llama.cpp Prometheus metrics at `/metrics`.

### How a route shares work

The native and browser runtimes build one ordered selection, use the same encoded activation for gate and up, and wait for the transformed intermediate before down. The [integer program](prism/products/consequence.rs) addresses signed four-lane results and their two-lane components independently of the consumer. Each consumer applies its own multiplier, scales and ordered floating-point fold.

The [route scheduler](prism/products/disclosed.rs) can share one integer contribution between opposite orientations of a weight vector. It prices direct rows, pair lookup, on-demand canonical vectors, parallel sign construction, mirrored lookup and prepared indices. Each immutable expert has its own coordinate. Matching gate and up consumers borrow the ordered activation plan. The [sealed package comparison](prism/verification.md#full-routed-package) checks uncached public API responses in both orders. The earlier [gate and up experiment](prism/verification.md#fresh-package-comparison) used less decode CPU time but took longer to answer. The browser uses its existing SIMD128 execution path.

Run `node tools/measure-consequences.mjs BUILD` with the built browser workspace and local checkpoint. This [route trial](prism/consequences.json) executes in native Rust and Chromium SIMD128 using verified weights and two deterministic synthetic activations. The [Prism flow](prism/contribution-flow.json) checks that both consumers finish before release. This experiment remains separate from the [application measurements](prism/verification.md).

### One activation per host

The [provider contract](src/prism/provider.mjs) combines the verified graph, weights, host API and measured CPU grant into one κ. A launch uses that activation for execution and records its identity in OpenTelemetry and execution receipts. Weight addresses remain independent of the machine. The provider covers the capabilities needed for this computation. It does not request unrelated device permissions.

- Linux uses the CPU count available to the process for both prefill and decode. The local `/health` route reports `providerKappa` and `workers`. Dense F32 copies and eligible indexed rows use checked whole spans. BF16 input conversions preserve the vTensor matrix plan. The verifier reads the entire checkpoint with sequential, single-use advice. Sparse tables use random-access advice and routed projections request the selected byte spans before compute. The native indexer borrows the pooled key view and writes scores directly into disjoint output rows. The OS decides physical page residency. The worker pool publishes ready rows through Linux futex bitsets, waking the caller only when it is waiting for a result.
- Browser chat uses the reported worker capacity subject to explicit configuration. The defaults for ring placement, slot extent and concurrency come from the bound bridge heap, GGUF workspace, routed expert count and admitted Prism credit and occupancy limits. Each completed read releases its own credit. OpenTelemetry records local expert reads in `vtensor.worker.local_bytes`, confirmed cross-thread weight payload in `vtensor.transport.confirmed_bytes` and total snapshot reads in `vtensor.storage.source_bytes`. The `vtensor.expert` attributes separate first encounters, within-request reuse and cross-request reuse, including verification and installation. The [provider accounting guide](prism/lifetime.md) defines those counters and the scope of the capacity measurement. These byte counts exclude control messages and do not measure physical disk traffic. The existing limits of the WASM32 address space still apply.
- The [bare-metal provider](prism/products/provider.rs) uses the same activation encoding. A board supplies a trusted activation digest, checkpoint map, BLAKE3, scheduling and settlement. It executes addressed blocks and live activation operations without an allocator, recording separate settlements for each. Prepared projections are reusable against the same activation, checkpoint generation, view and execution profile. The [cell contract](prism/products/cells.rs) publishes key, value, index and recurrent data together under an ordered parent. A host supplies available workspace and borrowed extents. Only the latest head may restore recurrence. The [AArch64 bare-metal firmware](bare-metal/) includes a QEMU launcher, a full-model build from pinned local shards and [measured inference results](bare-metal/context/README.md#measured-results). This source target is separate from the downloadable Linux API.

### Reading the native cost measurements

- `vtensor.provider.operator.duration` assigns each completed numerical node to one operation family. Routed and dense row products, general matrices, transfer nodes, recurrent updates, attention, activations and other nodes form a partition of evaluated node time.
- `vtensor.provider.synchronization.duration` splits the caller's synchronization time into dispatch, unfinished worker time after the caller completes its own work, and settlement after all workers finish. The latter includes scheduling and joining. These intervals are already inside the operator measurements.
- The phase counters cover address planning and prefetch submission, activation encoding (projection), contraction and output scatter (materialization). A page fault can stall its consuming operation. Use process I/O counters for physical reads. Never add CPU, wall time, byte counts or overlapping phases together.
- `vtensor.provider.quote.cpu` counts thread CPU seconds spent evaluating both strategies. `vtensor.provider.decisions` counts actual fused and shared IQ3 rows, their total activation lanes and newly quoted geometries independently.

### Shared arithmetic

[The row program](prism/products/rows.rs) has no OS calls, allocator or model-specific dimensions. Both CPU hosts use it for ordered binary32 dots and Q8_0, IQ3_XXS, IQ3_S, Q4_K, Q5_K and Q6_K contractions. The program derives every legal IQ3 coefficient vector from the verified grid, its sign pattern and odd multiplier at build time. It projects every binary16 scale once and rejects non-finite values. Together the tables use 1.75 MiB of read-only storage across all rows. The [native planner](native/schedule.rs) groups compatible visits. The [native IQ3 selector](native/expert.rs) runs the actual fused and shared kernels in both orders on the same complete row, including pairs and any odd tail. It checks every result bit and retains the lower thread CPU cost for that provider, encoding, byte width, stride, routing mode, worker count and activation count. The provider retains decisions and the immutable coefficient tables. It discards live inputs when the graph ends. Worker tickets cover complete rows with all activation lanes. The IQ4_NL coefficients come from Verdant. Within a graph, an encoded input is reusable only while its source identity, span, row addresses and encoding match. Overlapping writes, opaque operations and graph release invalidate the corresponding values. OpenTelemetry counts newly encoded and retained rows separately. The [browser dispatcher](pages/products.patch) groups dense inputs by weight address and routed inputs by expert. Its [WebAssembly kernel](pages/activations/src/lib.rs) expands the block once per strip of the GGML tile, keeps independent sums in input order and handles partial strips. A change of broadcast position ends a group before a different weight base can enter. The SIMD128 kernel pairs K-format positions that contribute to the same sum, so integer dot products leave the final floating-point reduction unchanged. Changed activations receive their own products. Formats, positions and the operation profile must agree before any reuse. This saves repeated unpacking within a batch without retaining a second decoded checkpoint.

On Linux x86-64 the [K-format kernel](native/dense.rs) pairs and widens each admitted Q8 activation once. A 256-code block uses 256 additional bytes of workspace while its prepared input is live. Q4_K, Q5_K and Q6_K rows consume those pairs directly using SSE2. The [build check](native/check-dense.rs) compares every intermediate fold with the portable arithmetic. See the [dense execution measurements](prism/verification.md#dense-execution-in-v0717) for the difference between row CPU cost and user-visible latency.

The [activation kernels](prism/products/ops.rs) define the arithmetic for native, browser and bare-metal targets. The [native lowering](native/projection.patch) pairs mantissa products, limits the final subtraction to the proven carry window and parallelizes RMS across whole rows. The gated delta transition decays a working row, contracts with the key, applies the correction and contracts with the query. Exact integer accumulation preserves cancellation and rounds each contraction once. The working state stays in place and scratch holds one factor per supplied gate. RMS preserves the ordered binary64 sum of binary32 squares. Hyper-connection preprocessing preserves connection order and supports both shared weights and per-coordinate gates. The build regenerates the [fixed-point exponential profile](prism/products/exponential.rs) from the locked Verdant source and checks it byte for byte.

The [activation generator](prism/products/vector.mjs) specializes the pinned vTensor program at build time for Linux and WebAssembly. It keeps the SIMD128 grouping and per-row tail rule. The [Linux executor](native/pointwise.rs) assigns whole output rows to workers, runs a single row on the caller, observes input strides and broadcasts, and writes disjoint dense spans directly. It stages strided or aliased outputs until all reads have finished. This also covers sliding state-space convolution and in-place views. See [the measurements](prism/verification.md#activation-and-weight-transfer-measurements) for scope and reproduction.

Run `node tools/check-portable.mjs` with the Rust targets declared in the graph installed. It emits a Rust library for each target under `.local/products/`. A bare-metal caller can prepare an immutable block, apply it to independent activation blocks and finish each accumulator in order. The check also runs a local host fixture with a shared activation, five different inputs, a corrupted payload address and a rejected offset. The native build regenerates the [IQ3 tables](prism/products/grid.bin) using the locked [Verdant grid program](prism/products/grid.rs) and requires exact equality.

The board API accepts `Operation::Rms` for one row, `Operation::Hyper` for a token and `Operation::Delta` for a head. Submit these through `Provider::compute` with exclusive output and scratch views. Only publish the working state and outputs after success. To reproduce the Cortex-M4 arithmetic test after the portable build, install Python packages `unicorn` and `pyelftools` in a test environment and run `python3 tools/check-arm.py`.

[Atlas source identities](prism/atlas.json) record the formal reference separately from weights, arithmetic and host builds. Run `node tools/atlas-source.mjs PATH_TO_LEXLEAN` on the recorded revision to compare every source and Lean output against its manifest. This check establishes file identity. It does not prove the learned weights or infer model correctness from the Atlas.

## Uncached inference

[Fresh chat measurements](prism/verification.md#fresh-chat) include the system prompt, template and sampling. The Linux diagnostic uses a new process for each host and excludes model startup. After building both targets, run the commands separately on an idle machine with the checkpoint installed. The browser argument is the prepared wllama directory.

```sh
node tools/measure-fresh.mjs native .local/prism prism/fresh-request.json
node tools/measure-fresh.mjs browser "$WLLAMA_BUILD" prism/fresh-request.json
```

For a scored native trial, run `node tools/measure-fresh.mjs native .local/prism prism/fresh-double.json`. This records the executable hash, visible text and returned log probabilities alongside elapsed time, process CPU and physical storage reads. Repeat with the other binary on the same idle host. Compare the returned scores and text before interpreting timing differences.

The [fresh browser comparison](prism/representation-comparison.json) includes the request, raw counters and both Wasm identities. The `postVisible` section counts complete gathered positions after the first visible event. Delivery of that event can lag the decoder.

The request file is a test input. Each measurement requires zero cached tokens, visible text and at least one subsequent decode step. Linux process I/O includes read-ahead and excludes page cache hits. CPU seconds sum work across the team. Browser counters also describe verified leaf buffers and deliveries to GGML.

## Build and verification

The [qualification workflow](prism/qualification.md) resolves the dependencies of a prepared candidate, runs the client and numerical probes, checks their identities and compiles the service and decoder receipts through Prism Console.

The [live acceptance report](prism/acceptance.md) covers OpenCode, deployed chat, reasoning, prefix reuse and the outstanding physical memory bound. The [provider memory audit](prism/lifetime.md) distinguishes weight estimates, initial buffer capacities and transfer counts. It also describes how to test the deployed chat through normal browser cache discovery.

Use the root of `main` for GitHub Pages. Commit the generated static files alongside their sources. Once the release evidence, versioned download links and local binary match the new version, run `bash tools/publish-release.sh PATH_TO_RELEASE_NOTES` from a clean checkout on `main`. The script verifies the package and checkpoint, runs the test suite, pushes the tested commit, publishes a GitHub prerelease and downloads both assets to verify the public checksum. The updater tracks these versioned prereleases. Once Pages reports a completed deployment, run `bash tools/check-pages-release.sh` to verify the public entry point, service worker, inference bundle and WASM against the tagged commit. Weights, intermediate builds and test logs stay outside Git.

```sh
npm ci
npm run prism:check
npm test
npm run serve
```

The preview serves the app at `http://127.0.0.1:8787/` and the synthetic streaming benchmark at `/web/index.html`. Use `npm run sweep` to regenerate the benchmark receipt. The packer and synthetic fixtures exercise storage and transport in isolation. They are not model import routes.

* **Prism** — A release change starts with the manifest and model, then requires a fresh MCP validation, WASM emission, replay vectors and verified flow. `tools/identify-qwen.mjs` takes a manifest and shard directory, verifies the publisher checksums and calculates the ordered root. Build the browser catalog with `node tools/index-experts.mjs SHARD_DIRECTORY PATH_TO_CHECK_GGUF_MJS` using the GGUF reader built by the overlay. Its JSON goes to stdout and the catalog κ goes to stderr. `node pages/geometry.mjs --inspect`, run with the patched browser sources as the working directory and the script path resolved from this repository, reports the two provider alignments. A change to any of these inputs requires a new Prism emission.
* **Routed computation** — The [parameterized transformation](prism/transform.md) is part of the release. `npm run prism:check` verifies the coefficient domain, shape bindings, demand history and publication lifetime. The Pages build also executes the SIMD128 row check before linking. The release comparison records the worker and binary digests, expert decisions, memory and native/browser scores in [verification.json](prism/verification.json). Keep the generated site, Prism proofs and matching native package on the same application identity.
* **Qwen text graph** — The [ordered coefficient comparison](prism/trunk.md) executes all 40 main layers, causal continuation and vocabulary readout on the Qwen checkpoint. Run `npm run trunk:check -- PATH_TO_PREPARED_WLLAMA` with the native GGML build and checkpoint in place. Run `npm run encoded:check -- PATH_TO_PREPARED_WLLAMA NODE_INCLUDE` on Linux for the [encoded CPU comparison](prism/trunk.md#encoded-activation-contract). Both profiles run through the same graph. The [production comparison](prism/trunk-native.json) records the API's predictions.
* **Independent dense import** — `node tools/import-muse.mjs` lowers the [pinned Muse Glimmer architecture](prism/muse/README.md) from public metadata using the same indexed language. The [decoder comparison](prism/decoder.md) checks a Muse layer and a recurrent Qwen layer against an independent reference with real weights. Run `npm run decoder:check -- PATH_TO_PREPARED_WLLAMA SHARD_DIRECTORY` for that comparison. Run `npm run muse:check -- SHARD_DIRECTORY` for the [complete 52-layer text comparison](prism/muse/README.md#complete-text-comparison), including vocabulary scores and greedy continuation. No Muse weights are bundled or served.
* **Portable kernels** — Install Rust with the wasm32-unknown-unknown target and run `npm run build:wasm`. The source revisions and digests are in [tools/kernels.lock](tools/kernels.lock). Changed identities require fresh admission.
* **Current Pages host** — [Rebuild and verify the generated browser reader](prism/placement/README.md#reproduction) on the verified upstream UI tree. The underlying source build below produces the base runtime before host specialization.
* **Browser** — Set `VTENSOR_SRC` to a vTensor checkout and install its pinned Rust toolchain with the wasm32-unknown-unknown target. Install Emscripten 4.0.20, CMake, rsync and the standard Unix build tools. Run `npm run pages:build`. Set `PAGING_FIXTURE` to ggml-org/models tinyllamas/stories260K.gguf to run the independent CPU equivalence check in a browser. It compares paged and resident output across KV growth.
* **Release verification** — Build the native package first. Use `npm run pages:build -- --verify` with Chromium installed for the pinned Playwright version. For a fast preflight on a prepared wllama tree, `node tools/check-bindings.mjs "$WLLAMA"` runs import and physical page planning on both checkpoint headers. Before staging the site, the build verifies local Qwen weights, compares activations and matrix products for the checkpoint’s row shapes and runs the same numeric prompt on both hosts. It checks an exact repeat, a changed sampler, a ranking that excludes the sampled token, an appended token and its repeat against both hosts. A separate generation with prompt caching disabled checks the continuation. The coding test uses the checkpoint template and tokenizer, reconstructs the n-gram row addresses from GGUF and compares the first prediction after the whole prompt. Any difference in the returned scores fails the build. See [verification results](prism/verification.md).
* **Linux** — Use the pinned [vTensor](https://github.com/afflom/vTensor) Rust toolchain and locked dependencies, CMake and C and C++ compilers. Set `VTENSOR_SRC` to its checkout and `NODE_LICENSE` to the license file for the Node distribution used for SEA packaging. Run `npm run native:build`. The build checks the provider digest and the pinned upstream host archive. Find the two release files in `.local/`. A different toolchain can change the provider identity, which requires a new reviewed Prism binding.
