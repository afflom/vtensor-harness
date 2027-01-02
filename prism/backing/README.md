# Ship Prism and its model together

An existing [offline bundle](../offline/README.md) is already usable without the original checkpoint files. To send it to a machine with no access to the model host, export one standard uncompressed PAX tar archive. The current [measured archive](archive.json) contains 318 files in 18,588,579,840 bytes, including the chat app, the local launcher, licenses and the full browser projection. It needs extraction before use.

## Build and run

Start in the trusted release checkout with its Node dependencies and Python 3.11 or newer. Set `BUNDLE` to the installed offline directory. Write to a **new** file on a volume with enough free space.

```sh
node tools/backing/archive.mjs "$BUNDLE/model" /media/transfer/Prism.tar
```

If starting without a local installation, [stream directly into the installed bundle](../offline/README.md#build-directly-from-the-download-stream) once. That builder consumes the pinned source streams without writing a GGUF file. The archive command uses only the installed model and trusted release checkout. It never modifies the installed files. You can also use `-` as the output to stream to a trusted receiving process. A stream can fail after sending bytes. Check the producer exit status and verify the complete digest before using the result.

For this exact build compare the SHA-256 of the received file with [the archive record](archive.json) obtained independently from the trusted release. With the verified archive in the current directory, unpack into a new folder. The following example uses GNU tools.

```sh
echo 'ae8a95ad62664aa36e66aeb4018e773bfb0309b1c6c304ad760d526379dd92ef  Prism.tar' | sha256sum -c - &&
  mkdir Prism &&
  tar -xf Prism.tar -C Prism &&
  cd Prism &&
  python3 start.py
```

In the browser choose **Open Prism folder**, then the extracted **model** folder. If the page reloads to activate its service worker, choose the folder again. The launcher serves only the app on loopback. The [public Pages app](https://afflom.github.io/vtensor-harness/) can open the same folder. Its static assets are delivered separately from the model.

Keep the verified installation and independent recovery media. A hard link to the original volume shares its storage. To check the installed application and both logical source digests, run `node tools/image/check-bundle.mjs /path/to/Prism` from the trusted release checkout. The [inverse projection](../offline/README.md#recover-ordinary-checkpoint-files) can recreate the source shards. The learned coefficients remain necessary for exact inference.

## How the representation is bound

1. During release qualification the [seal compiler](../../tools/backing/seal.mjs) verifies the original logical digests, the trusted directory and headers and the gap-free physical coverage. It records [a digest of just the browser operand stream](physical.json) bound to the placement and logical identities.
2. On each export the [archive builder](../../tools/backing/archive.mjs) derives the same range from the authenticated directory and uses the pinned physical digest. It reads 18,532,219,392 operand bytes once in physical order. The [writer](../../tools/backing/archive.py) synthesizes zeroes at every unowned offset to preserve coordinates. Boot data, unrelated volume contents, local history, origin port and input scripts stay out of the archive.
3. The writer hashes the operands during emission and hashes the complete outgoing archive separately. A named destination is linked into place after verification and flush. No second model-sized staging file is needed beyond the output itself. The archive digest covers the emitted stream. A transfer still requires verification on the destination.

The full-size qualification streamed the output through an independent SHA-256 calculation and GNU tar directory traversal. It did not save or extract another full-size archive. [Fixture tests](../../test/browser-backing.test.mjs) extract an archive with the sources removed, reconstruct the original digests, check unowned offsets, and reject changed operands and existing destinations. The [offline UI test](local.json) uses the installed bundle.

## Reader demand and physical occupancy

Two new Chromium processes used the installed image and the same 75-position workload, with zero cached prompt positions. The released worker, numerical module, route order and visible answer matched. The rows below refer to the full request except where labeled.

| Observation | [First process](first.json) | [Second process](second.json) |
| --- | ---: | ---: |
| Expert bytes present at initial observation | 696,325,120 | 4,248,443,648 |
| Distinct expert bytes requested | 6,190,891,008 | 6,190,891,008 |
| Repeated expert reader bytes | 1,503,641,600 | 1,488,191,488 |
| Storage reads charged to browser process, bytes | 6,352,822,272 | 2,726,264,832 |
| Routed multiply-accumulates | 85,714,796,544 | 85,714,796,544 |
| Renderer CPU seconds | 290.48 | 295.11 |
| First visible text, seconds | 47.34 | 49.98 |
| Completed response, seconds | 77.48 | 71.59 |

The [placement relation](../obligations/backing.mjs) intersects the union of actual expert ranges with the host page map at request start, first visible text and completion. A byte counted as retained was present at both endpoints. It could have been evicted and read again in between. The observations confer no memory lease or numerical authority. Process I/O includes unrelated activity and omits other processes. CPU time spans multiple threads. Sampling perturbs timing. These two trials establish neither causality nor a speedup. Lower storage reads alone did not reduce the measured time to first text.

## Reproduce

Run `node tools/backing/verify.mjs prism/backing` to replay the [Console receipt](equivalence.json) locally. To repeat the measurements on Linux with a prepared browser build and an owned local volume, run the following from the release checkout.

```sh
bash tools/backing/qualify.sh "$WLLAMA" "$BUNDLE" "$EMPTY_SCRATCH"
```

Only the public aggregates, code digests and graph bindings enter the release. Local page maps, process identifiers and raw traces remain in scratch. Console receives operation identifiers, dependency edges and content digests.
