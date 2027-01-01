# Browser route preparation

The numerical team publishes the multiplicities of the actual selected experts. The [browser compiler](../../tools/ready/lower.mjs) uses that ordered selection twice. The next source interval can be read as soon as the current transport has drained. The executable destination can be acquired only when the preceding numerical read has joined. The two stages do not compete for the same grant.

## What can run together

The worker's [transport resolver](../../tools/ready/transport.mjs) walks the nonempty suffix of a disclosed selection. The catalog supplies each payload identity. The existing compiled operand guest checks whether a preparation is required. An already resident representation needs no transport. Matching occurrences of one payload share the source read. The frontier fits the current gather's admitted transport reservation even when the numerical reader owns all the executable space.

An idle proof worker can read and verify a missing immutable span while the current computation runs. It hands over the verified buffer once. Work that still requires verification at the placement barrier uses the actual private destination in shared WASM memory. The helper returns a receipt containing its job identity, bounds, digest and duration. A failed check cannot publish the destination. The previous immutable source proof still applies when restoring a retired representation from the same generation. An active numerical reader keeps its pin until the existing join. The tests exercise a single executable slot, damaged source data, stale deliveries and invalid bounds.

The scope of this release is a disclosed selection of one projection. The next projection has its own source authority. Disclosing a route supplies neither an activation nor permission to cross that authority. This stage does not change the numerical WASM or the way it shares coefficients among activation columns.

## Fresh Chromium comparison

All runs evaluated 48 uncached positions and generated one token. Both pairs used local shards, the same arithmetic module, 12 numerical workers and the normal browser worker entry point. The [paired record](pairs.json) contains the worker identities, host load snapshots, reader counters, usage and top scores. Times are seconds. Materialization is measured inside inference. The wall clock also includes startup and test harness costs.

| Order | Worker | Materialization | Inference | Launch through delivery |
|---|---|---:|---:|---:|
| First pair | Concurrent | 8.55 | 35.27 | 45.83 |
| First pair | Control | 13.76 | 34.70 | 51.42 |
| Second pair | Control | 14.22 | 35.64 | 45.75 |
| Second pair | Concurrent | 7.80 | 32.91 | 44.32 |

The mean measured materialization interval decreased from 13.99 to 8.17 seconds. The mean inference time decreased from 35.17 to 34.09 seconds. The first pair regressed by 0.58 seconds in inference and the second improved by 2.72 seconds. Wall time improved in both orders, with different startup durations. The evidence supports a shorter wait for operands on this host. Two pairs do not establish a general throughput improvement.

An [earlier experiment](isolated.json) issued reads in advance but verified only during placement. It reduced the materialization interval in both orders, yet its mean inference time increased from 34.02 to 35.57 seconds. The observations are retained as a negative result. That worker is not shipped.

## Separate accounting

Each fresh run read 4,743,311,484 logical bytes including 40,669,308 indexed row bytes. All 11,067 expert leaves required verification. The candidate charged 4,295,270,400 bytes to early transport. It joined the entire issue and withdrew no bytes. An early read can be checked at placement or by an independent lane. Proof worker bytes and early read bytes therefore have different meanings. The aggregate hash durations overlap other work and cannot be added to the measured materialization interval.

The maximum reported transport buffer remained 3,604,480 bytes. The destination write remains necessary with the current Blob API. Source requests are independent of physical disk caching. The transport peak is a provider counter and excludes browser internals. The route column count measures multiplicity. It does not count instructions or prove that two products have identical numerical results.

## Continuity and load

All nine [lifecycle cases](lifecycle.json) matched the preceding release's ordered payload and stride digests, usage, generated IDs and reported top scores. [Withdrawal](withdraw.json) covered active and queued cancellation with an independent survivor. These tests compare the observations exposed by the worker. They do not compare every internal floating-point value.

The [later control run](control.json) completed eight generated tokens in 27.74 seconds and the 48-position case in 36.70 seconds. The candidate had taken 39.51 and 60.87 seconds respectively. These sequential runs saw different host pressure and different checkpoint traffic. Both slower results remain regression risks. A one-position route already fits in one gather, so there is no later group to prepare within that projection. No sustained generation benefit has been established.

The [separate coding stream](stream.json) processed 75 uncached positions and generated 13 tokens. First nonempty streamed text took 136.25 seconds after submission and completion took 261.02 seconds. The expression triples its argument. The Markdown fence violated the request for only the expression. The host ran other builds and ARM64 emulators during the test. The one-minute system load average rose above 50 on a 12-logical-CPU host. A low-priority Pages build overlapped the latter part of this request. This observation shows the high latency that is still possible under contention. It does not establish the effect of the worker change on generation.

## Reproduction

Use the prepared Wllama source tree, its installed browser dependencies, the two local model shards and the repository's compiler toolchain. The comparison runs both worker orders before the lifecycle checks. The final command checks published site evidence against this checkout and requires the historical Git objects.

```sh
node --test test/browser-ready.test.mjs
work=$(mktemp -d)
bash tools/ready/qualify.sh "$WLLAMA_ROOT" "$work"
node tools/ready/verify.mjs prism/ready
```

The local Chromium fixtures exclude remote model discovery, downloading and UI rendering. The site verifier checks deployed files and worker code independently.
