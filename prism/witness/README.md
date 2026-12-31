# Verification through a numerical continuation’s lifetime

The [previous provider](../overlap/README.md) shared the proof between overlapping reads. Once the last reader released it, the next consumer hashed the entire state again. A producer also had to hash the payload before publishing it.

The [Linux compiler](../../tools/witness/prepare.mjs) now attaches that first proof to a kernel read lease. The provider retains the open file description while the numerical representation is eligible. A new worker can restore the state independently without another digest pass. It still reads the payload into its own execution state. This change leaves the numerical library, weights, recurrent cuts and arithmetic schedule unchanged.

## Conditions for reuse

The service needs private local Linux storage supporting [file leases](https://man7.org/linux/man-pages/man2/F_SETLEASE.2const.html) and readable `/proc/self/fdinfo`. The native helper takes a read lease before accessing the bytes. The provider checks the active lease, owner, file type, link count, device, inode, size and modification and change times. Publication can rename the same leased file. Subsequent restores validate the backing before and after the worker read and require the existing causal and numerical checks. A broken lease, replacement or mismatched digest cannot authorize a restore. The runtime directory must stay under the provider’s exclusive control.

On a service reload, the outgoing provider can convey identifiers and measured verification durations alongside the saved state. It never transfers a kernel lease. The new process admits known demand when the recorded evaluation cost exceeds the observed verification cost. It orders those candidates by the difference and runs verification during activation. A foreground request suspends discretionary verifiers. A matching dependency promotes its verifier and joins its result. Shutdown cancels unfinished work and closes the descriptions. An ordinary stop discards the temporary state.

The health endpoint reports process-local verification counters. Verified bytes count digest inputs. Borrowed bytes count uses of already published proofs. Retained bytes count published claims until retirement. They may include a revoked claim awaiting cleanup and do not measure resident physical memory. The OpenTelemetry span `prism.continuation.verify` records stage, bytes and elapsed microseconds. The measured duration can include suspension.

## What was measured

* In the [concurrent trial](branches.json) two consumers returned 8 and 3 in 11.42 seconds together after the shared root. Each reused 77 prompt positions and evaluated 25. Both answers and reported log probabilities match separate 102-position controls. The controls ran serially.
* The [ten-position check](probe.json) required one new position in each of the live and reopened cases. Both output digests equal the uncached control.
* The [file fixture](leases.json) uses a sparse file of the previous handoff’s length. Two separate read intervals borrowed a total of 269,101,800 bytes of proof coverage after one 134,550,900-byte verification. The reload test suspended and promoted one verifier for two subscribers. The [fixture](../../tools/witness/check.mjs) also changes the inode while the original lease is active and opens a conflicting writer. Neither change permits use of the earlier proof.
* In the [HTTP restart trial](upgrade.json), RC 16 supplied a state with no preparation record. The new provider verified 134,550,900 bytes during the follow-up. After a streaming RC 17 conversation and another reload, the provider had verified all 134,550,900 bytes by its readiness check. The next request borrowed that proof with zero additional digest bytes. Both follow-ups reused 87 positions, evaluated 25 and returned the same answer and score digest. The on-demand follow-up took 15.97 seconds and the prepared one took 24.68 seconds. The producers, startup times and host load differed. These observations show no follow-up latency win.
* The [pressure trial](result.json) admitted a 708,435,968-byte initial workspace under a 2,663,305,216-byte memory limit. Fresh delivery took 25.50 seconds. Exact replay took 23 ms with zero evaluated positions.

These trials establish numerical reuse and verification work. They do not establish faster fresh-token arithmetic or joint matrix execution for different suffixes.

## Reproduction

From the repository root, start with the prerequisites for [Linux activation](../activation/README.md), the authenticated RC 16 executable and the pinned BLAKE3 crate. The release build and qualification use Prism Console. Use new directories for the build and evidence.

```sh
bash tools/witness/build.sh "$tree" "$previous" "$crate"
bash tools/witness/qualify.sh "$tree" "$evidence" "$previous"
node tools/witness/verify.mjs prism/witness
node tools/witness/materialize.mjs "$reconstruction"
```

The [local verifier](../../tools/witness/verify.mjs) checks the predecessor, application identity, numerical controls, lifecycle observations and dependency receipt. Issuance additionally reads the embedded helper from the packaged executable and compares it with the admitted digest.
