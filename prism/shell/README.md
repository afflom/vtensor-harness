# Offline installation and browser image continuity

[Open Prism](https://afflom.github.io/vtensor-harness/) and choose **Open Prism folder**. On a first visit the browser may need to reload for shared memory. Choose the folder containing the [verified browser package](../image/README.md). Keep the model image, catalog and headers together. The application delivery image in this release contains application resources only. The model stays local and outside HTTP storage.

The browser can run from the packaged representation independently of both original checkpoint shards. Run `node tools/image/check.mjs "$PACKAGE"` to verify recovery of their complete numerical contents from the image, catalog and headers. This operation streams both logical shards in order and creates no copies. A linked file shares storage with the other name. Verification does not provide a second backup.

## What moves

The [compiler](../../tools/shell/compile.mjs) resolves the emitted precache closure with the [operand compiler](../obligations/shell.mjs). The document's immutable references and the pinned numerical module can use their existing HTTP representations. The remaining dependencies share a content-addressed compressed transport, with a distinct cache key and MIME type per logical resource. Mutable configuration stays outside this closure.

The browser verifies the input digests via Fetch integrity. Direct admission and decompression proceed independently. Records completed from the same decompressor chunk can publish together. Their writes settle before the next read. Activation requires both branches. A failed installation drains publishers, drops its candidate cache and reports the failure to the waiting page. The previous worker retains its own cache. Updating any packed resource currently requires retransferring the compressed image.

## Measurements

Fresh Chromium profiles on loopback ran control, candidate, candidate, control against the same HTTP cache policy. Each trial checked every cached body against its build after timing. Means cover two runs per build.

| Observation | Previous | Candidate |
| --- | ---: | ---: |
| HTTP responses through isolated page | 322 | 28 |
| Response body bytes on test server | 31,308,486 | 20,007,580 |
| Activated worker and visible start control | 1,198 ms | 1,181 ms |
| Isolated page with visible start control | 2,477 ms | 2,450 ms |
| Verified application cache entries | 296 | 296 |

The latency differences are small and the first pair favored the control. These byte counts exclude protocol overhead and CDN compression. The new transport adds 1,666,108 bytes to the published files. Corrupting either the transport or the WASM module independently produced a visible installation failure, zero retained candidate caches and complete recovery on reload.

The [offline UI trial](chat.json) began with an empty browser profile. It activated the local image in 15.28 seconds. The requested expression appeared 59.86 seconds after submission and the turn completed in 72.57 seconds. There were zero external requests, zero model requests and no stored model copy. The [worker stream](stream.json) separately measured 75 uncached positions, 13 generated tokens, 7,679,631,360 bytes read locally, 2,921,974,696 peak runtime bytes and 3,604,480 peak transport bytes. These are instrumented runtime counts. The worker and numerical WASM are unchanged. This release makes no claim of a faster contraction or reduced model operand demand.

## Reproduction

Use the same [prepared Wllama tree](../volume/README.md) and local package used for delivery qualification. Supply an empty work directory and a checkout of the [previous Pages tree](https://github.com/afflom/vtensor-harness/tree/3744c38d1f2695e34868847c7a0d11d9fafb424a). The trial server binds only to loopback.

```sh
bash tools/shell/build.sh "$WLLAMA" "$WORK"
node tools/shell/trial.mjs "$WORK/control" "$PREVIOUS" "$WORK/results/initial-control.json"
node tools/shell/trial.mjs "$WORK/control" "$WORK/site" "$WORK/results/initial.json"
node tools/shell/trial.mjs "$WORK/control" "$WORK/site" "$WORK/results/confirmation.json"
node tools/shell/trial.mjs "$WORK/control" "$PREVIOUS" "$WORK/results/confirmation-control.json"
for fault in image direct; do
  node tools/shell/trial.mjs "$WORK/control" "$WORK/site" "$WORK/results/corrupt-$fault.json" "$fault"
done
node tools/ready/stream.mjs "$WORK/control" "$WORK/results/stream.json"
node tools/interleave/withdraw.mjs "$WORK/control" "$WORK/results/withdraw.json"
node tools/package-source/chat.mjs "$WORK/control" "$PACKAGE" "$WORK/results/chat.json" "$SITE_URL"
node tools/shell/verify.mjs prism/shell
```

Serve the staged site at `$SITE_URL` with a trailing slash for the offline UI trial. The final command verifies the published measurements against the release, including predecessor identities. Use a Git checkout with history for predecessor blob verification. The Prism receipt binds the dependency graph and observations. It does not independently benchmark the browser.
