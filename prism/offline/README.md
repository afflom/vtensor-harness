# Ship the browser with its model

Prism can run from a transferred directory containing the app and the exact encoded checkpoint. The machine that runs it needs Python 3 for the loopback launcher and a browser with service workers, WebAssembly SIMD and shared memory. It needs no model host, account, ARM toolchain, Node installation or generation service.

Run `python3 start.py` in the bundle. Click **Open Prism folder** and select the **model** subfolder. The first click can reload the page to activate the service worker. In that case click the button again. When the app says **Running locally**, send a message. On reload, select the folder again. The [Pages app](https://afflom.github.io/vtensor-harness/) can also open this same **model** folder. The public site delivers the software separately. It does not contain the model parameters.

## Verify a transfer before retiring source files

Run this from the matching **trusted release checkout** on the receiving machine. Point it at the whole bundle, one level above the model folder.

```sh
node tools/image/check-bundle.mjs "$BUNDLE"
```

The [verifier](../../tools/image/check-bundle.mjs) compares the launcher and all served files with the release. It checks the image directory, headers and every operand by hashing both logical shards in source order. It uses no network, creates no checkpoint files and ignores the supplied certificate. The printed `key` identifies the program and verified model together. Compare it across transfers. Changing directories preserves the key.

This is a full read at transfer time. Chat startup still verifies only what it needs. The key excludes unserved documentation, the assigned loopback port and regions of the image outside the browser's operand domain. It does not certify firmware or subsequent changes. Use a stable copy while checking and keep independent recovery media.

## Build directly from the download stream

On the build machine, use the release checkout with its Node dependencies and Python 3.11 or newer. Supply a new bundle path on a volume that can hold the image, metadata and app. Run the following from the repository root.

```sh
node tools/image/stream.mjs "$BUNDLE"
node tools/image/check.mjs "$BUNDLE/model"
```

The [streaming builder](../../tools/image/stream.mjs) fetches the HTTPS sources named in the [checkpoint manifest](../qwen.json) once during packaging. It consumes each response in order. The [placement compiler](../obligations/volume.mjs) determines which ranges become headers and where to write each operand. The builder hashes the incoming bytes, rejects any incorrect length or digest and checks both reconstructed shard digests from the written image before publishing the bundle. It never saves a GGUF file. The image moves into place on the same filesystem without another payload copy.

A failed transfer ends the build and removes its pending directory. A forced process termination or power loss can leave a pending directory beside the destination. Keep the sources or a backup when needed for recovery. A local build still transfers the full checkpoint once. An offline recipient needs only the resulting bundle.

The [full-size comparison](../occupancy/projection.json) streamed the pinned files from local storage and compared every emitted range with an existing image. It avoided a second production image. Run `node tools/image/stream-check.mjs "$CHECKPOINT_DIR" "$BUNDLE/model"` to repeat it. The [fixture tests](../../test/browser-stream-image.test.mjs) exercise actual writes, mounting, recovery and interrupted streams.

## Build from checkpoint files

Use the checked out release with its Node dependencies and Python 3.11 or newer. From the repository root supply a new directory outside the checkout and the directory containing the original files named in [the checkpoint manifest](../qwen.json).

```sh
node tools/image/encode.mjs encode "$BUNDLE" "$CHECKPOINT_DIR"
node tools/image/check.mjs "$BUNDLE/model"
```

The build uses the existing [decoder layout](../../bare-metal/context/system/plan.py) and [independent binding audit](../../bare-metal/context/system/audit.py) on the committed operand inventory. It checks the resulting coordinates against the [volume pin](../volume/pin.json). The [placement compiler](../obligations/volume.mjs) checks physical and logical coverage. The [encoder](../../tools/image/encode.mjs) streams each original file in order, verifies its digest and writes each operand to its assigned position. The browser-only build leaves non-operand regions sparse. It is unsuitable for booting an ARM guest. It serializes the exact original headers and the placement directory alongside the image.

The build reads the completed package back in logical shard order and verifies both digests. Allow space for the complete image, metadata and app in addition to the sources during conversion. The destination must be new. Failed conversions clean up their own output. No source is deleted.

## Export an independent browser bundle

Use this to ship a model that is already installed, including one backed by a shared bare-metal volume. Supply the existing **model** folder and a new bundle path on the receiving volume. Run from the trusted checkout with its Node dependencies.

```sh
node tools/image/transfer.mjs "$EXISTING_PACKAGE" "$NEW_BUNDLE"
node tools/image/check-bundle.mjs "$NEW_BUNDLE"
```

The [exporter](../../tools/image/transfer.mjs) authenticates the catalog and headers, orders every disclosed range by physical address and checks exact coverage. It copies the contiguous operand range once into a new file on the destination filesystem. Offsets stay unchanged. Regions outside the browser grant read as zero. It verifies both original shard digests from the destination before attaching the app. No model server, local GGUF files, intermediate archive or source launcher is involved. Keep the source stable during transfer.

Allow room for the image, metadata and application. The [full-size plan](../coefficient-stream/extent.json) covers 18,532,219,392 operand bytes. The image retains its logical length of 18,551,603,200 bytes. Filesystem allocation depends on sparse file support. The [tests](../../test/browser-transfer-image.test.mjs) check independent recovery after removing the fixture source, offsets beyond 4 GiB, corrupt inputs and exclusion of unrelated volume data. The [offline run](../coefficient-stream/local.json) used the existing full-size bundle.

## Reuse an installed Prism image

If an existing browser package already contains the three model files, run the following on the same filesystem.

```sh
node tools/image/encode.mjs share "$BUNDLE" "$EXISTING_PACKAGE"
```

This creates a hard link to the existing image and copies only the metadata and app files. It verifies the entire result. It never switches to copying the image on failure. The image must remain immutable. A second link offers no protection against damage to the shared backing.

Copy the whole bundle to distribute it where authorized. The local launcher exposes only the application under `site/`. The browser gets the three inputs under `model/` through a file permission grant. The package does not load executable code from the model folder.

## What can be discarded

The original GGUF files are unnecessary for browser inference once the following contents are present and verified.

| File | Bytes | Role |
| --- | ---: | --- |
| `model/prism.img` | 18,551,603,200 | 18,532,219,392 bytes of operands in the admitted coordinate system |
| `model/site/headers.bin` | 11,006,784 | Both original header ranges |
| `model/site/catalog.json` | 809,498 | Address map and header digest |

A digest identifies data. It cannot supply missing learned coefficients. These files preserve the full 18,543,226,176 bytes of logical input. The table shows file lengths. Allocated blocks depend on sparse file support and sharing. None of these numbers measures working memory.

For a model-only transfer, check it with `node tools/image/check.mjs "$BUNDLE/model"` from a trusted release checkout. This ignores the bundled certificate. Before retiring source files, verify an independent backup and check whether other consumers need them. This verifies recovery of checkpoint data only. The full installed application and every future read require their own integrity and authorization checks.

## Recover ordinary checkpoint files

From a trusted checkout, use the [recovery tool](../../tools/image/recover.mjs) to verify the full inverse without writing a copy, or supply a new destination to recreate the original files. The second command requires space for both shards. It reads the recovered files back from disk and checks every byte against the release digests.

```sh
node tools/image/recover.mjs "$BUNDLE/model"
node tools/image/recover.mjs "$BUNDLE/model" "$NEW_CHECKPOINT_DIR"
```

The [streamed recovery](restored.json) used the real package without a second full-size output. The disk round trip used test fixtures. All offsets use positional I/O. Node 22.23.2 on the qualification host exposed only 1,371,734,016 bytes of the 18,551,603,200-byte image through its file-backed Blob API. The recovery command avoids that interface.

## Evidence

The [full bundle check](../image-grant/delivery.json) covers the released app, launcher and both logical checkpoint digests. The [offline browser comparison](../image-grant/README.md) measured the cost of preparing related projections across separate logical files.

The [image-only numerical comparison](../grid-translation/README.md) checked 9,225,216 linked row outputs and ran eight fresh Chromium requests with an empty checkpoint directory. The packaged model supplied all tested operands. The released browser worker remains selected.

[Projection](project.json) compares the real encoder's output ranges to an existing image without writing a second full volume. [Recovery](bundle.json) covers the shared package. [Offline chat](local.json) uses the bundled launcher and a fresh Chromium profile. It checks that requests for the three model paths return HTTP 404, disables the network before file selection, verifies a visible answer, checks caches and reloads the page. The [Console receipt](offline.json) binds the code and observations. This comparison does not establish a reduction in model bytes or inference latency.

```sh
node tools/image/compare.mjs "$CHECKPOINT_DIR" "$BUNDLE/model"
node tools/image/offline.mjs "$WLLAMA" "$BUNDLE" "$NEW_RESULT"
node tools/image/replay.mjs prism/offline
```

The browser probe uses Playwright from a [prepared chat build](../shell/README.md). The [round-trip tests](../../test/browser-encode.test.mjs) exercise full writes, source removal, exact mounting, failed conversion, existing destination protection and corruption on small fixtures.
