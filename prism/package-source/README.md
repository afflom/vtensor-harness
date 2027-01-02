# Open an existing Prism image on GitHub Pages

On [Prism](https://afflom.github.io/vtensor-harness/), choose **Open Prism folder**. The first visit can reload the page to activate the shared-memory service worker. Choose the button again after that reload. Select the dedicated [browser package](../image/README.md) directory, containing these three paths.

```text
prism.img
site/catalog.json
site/headers.bin
```

The browser may describe folder access as an upload. The page receives a list of files from the selected folder. Select only the dedicated package. Prism reads the three local files above, ignores the bundled application code and uses the worker delivered by Pages. No separate launcher is needed for this route. Reloading releases the grant. If a model is already cached, Prism uses it as before. A missing or rejected package cannot start a download.

## What can be discarded

The original GGUF shards can be absent at runtime. The [builder](../../tools/image/pack.mjs) verifies their complete logical SHA-256 identities against the volume and metadata, including data unused by a particular prompt. The app pins the catalog, verifies the headers and checks demanded operand data through its existing loader. The physical image still contains 18,532,219,392 bytes of operand data. An address or digest alone cannot recover those coefficients. Keep the image immutable and preserve independent recovery material. Other installations can still depend on the original files. No tool here removes them.

## Evidence

The [folder trial](chat.json) used a fresh Chromium profile, installed the site worker and disabled networking before granting access. The visible expression matched the [packaged trial](../image/chat.json). The checks distinguish the service worker's application assets and the initially empty model cache directory from persistent model files and live KV scratch. They do not measure every browser-internal allocation. The [stream](stream.json) and [withdrawal](withdraw.json) checks separately run the numerical worker against the normal checkpoint fixture. Those reader bytes are local traffic, independent of network downloads. No inference speedup follows from this packaging change.

To rebuild the UI, start with the same prepared tree as the [volume trial](../volume/README.md) and an empty work directory.

```sh
bash tools/package-source/build.sh "$WLLAMA" "$WORK"
node tools/package-source/chat.mjs "$WORK/control" "$PACKAGE" "$WORK/results/chat.json"
node tools/package-source/verify.mjs prism/package-source
```

The verifier checks the committed site from the repository root. The [Console receipt](equivalence.json) binds the prior image and execution evidence, generated application assets, worker checks, offline trial and release of the folder grant. The earlier measurements retain the shell and source identities under which they were made. The current release separately verifies the live shell against the same numerical worker and WASM.
