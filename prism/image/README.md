# Prism browser image

The local package runs the released chat UI and numerical worker against the same immutable operand file used by the ARM64 build. It uses the [sealed placement relation](../volume/README.md). No model URL is fetched. The [Pages application](../package-source/README.md) also accepts the same local package through **Open Prism folder**.

## Run the local package

1. Keep `start.py`, `site/`, `certificate.json` and `prism.img` together. Run `python3 start.py` from the package directory. The launcher serves static application assets on loopback and opens the address in your browser. Use a browser with the same WASM, SIMD and shared memory support required by the Pages app.
2. Choose **Open Prism image** and select the included `prism.img`. Browser file permission grants access to the selected file for this page. Reloading requires selecting it again.
3. Send a message. Stop the launcher with Ctrl+C when finished. It records the OS-assigned port in `.port` so the next launch can retain the browser origin. Browser history stays in that browser profile. Keep the port available on restart.

The launcher does no inference. It serves the UI, verified headers and placement directory. The image is outside its HTTP root. Blob views go through the normal snapshot, paging, ownership and verification contracts. The local package omits service worker installation because its static assets already live on the host.

## Build and verify

Use the prepared Wllama tree from the [volume qualification](../volume/README.md#reproduction), its matching immutable volume and the map directory containing `headers.bin` and `catalog.json`. Run from the repository root with the project's Node and UI dependencies installed.

```sh
bash tools/image/build.sh "$WLLAMA" "$PRISM_IMAGE" "$MAP" "$NEW_PACKAGE"
node tools/image/chat.mjs "$WLLAMA" "$NEW_PACKAGE" "$NEW_RESULT"
node tools/image/verify.mjs prism/image
```

The destination must be new and on the volume filesystem. The builder creates a hard link to the volume, verifies the emitted worker and WASM, and streams all logical ranges in original shard order through SHA-256. Keep the linked volume immutable. Editing either name edits the shared file. Copying the package to a different device requires transferring the full image. A hard link does not constitute an independent backup.

The original checkpoints are unnecessary at runtime once the verified package exists. Keep the model data until independent recovery and any other consumers have been accounted for. No input checkpoint is deleted by this tooling.

## Verify a package after a transfer

Run this read-only check from a trusted checkout of the matching release.

```sh
node tools/image/check.mjs "$PACKAGE"
```

The [checker](../../tools/image/check.mjs) needs only `prism.img`, `site/catalog.json` and `site/headers.bin`. It authenticates the directory and headers against release data and streams every logical checkpoint byte in source order through the same verifier used by the packager. It ignores any certificate in the folder. Exit status zero means both reconstructed sizes and SHA-256 digests match. The report separates logical checkpoint bytes from the total lengths of the three supplied files. Hard links can share the same physical storage.

Run this check separately from chat startup. It reads the entire model, creates no reconstructed files and never deletes the originals. It verifies model recovery only. It does not certify the bundled web app, ARM boot code, unrelated image regions or the existence of an independent backup.

See [verification during delivery](../cover/README.md) for the browser performance experiment.

## Accounting

The image occupies 18,551,603,200 bytes, including 18,532,219,392 operand bytes. The site includes a further 11,006,784 header bytes and 809,498 catalog bytes. The two logical shard digests cover 18,543,226,176 bytes. This proof binds the model data used by the browser. It makes no claim about executing the other bytes of the ARM64 image.

The [chat result](chat.json) records elapsed milliseconds for opening the UI, activating the selected image, displaying the lambda signature and completing the response. The last two intervals both start at submission. The probe opens a fresh Chromium context and uses the real file chooser and send button. It checks the visible expression against the [reference](../volume/stream.json), refuses external requests and inspects Cache Storage and the origin-private filesystem. It reports the byte sizes of live, lock-owned [KV scratch files](../../src/prism/cells.mjs) separately and rejects other filesystem entries. It does not measure every internal browser copy, model-wide numerical equivalence or a speedup. The model's arithmetic and fresh expert reads still apply.

The [flow](graph.json) and [Console verification](equivalence.json) bind the package recipe, prior placement proof, reconstruction, execution identities and browser observations. No model data is included in this repository contribution.
