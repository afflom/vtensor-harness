# Browser arithmetic and verification on a shared host

**Keep the released browser worker configuration.** The smaller team freed 33,419,384 bytes of reported runtime capacity on the fresh prompt. It required the same amount of routed arithmetic and the same operand traffic. It failed the [elapsed-time comparison](decision.json). This experiment grants no change to the deployed scheduler.

## Complete offline launches

Each arm ran four times in Chromium. All eight sessions opened the same local image with networking disabled and produced the visible expression `lambda x: x * 3`. The first assistant placeholder does not count as a visible solution. The signature measures the requested code. Completion measures UI settlement. A separate generation probe checks exact output including formatting.

| Mean elapsed seconds | Released | Smaller team |
| --- | ---: | ---: |
| Activate local image | 15.65 | 23.10 |
| Submit to visible code | 44.53 | 46.84 |
| Submit to completion | 52.79 | 54.70 |
| Select to visible code | 60.18 | 69.95 |
| Select to completion | 68.44 | 77.81 |
| Entire launch through teardown | 72.67 | 82.02 |

The [protocol](protocol.json) binds the first four launches, the reversed order and the comparison code before the second set. The [decision](decision.json) prices whole launches using the shared placement algebra. The residual compiler checks activation, submission, signature, completion and wall clocks separately on the reversed set, both sets and every omission of one adjacent pair. It requires a gain without a regression in each comparison.

A local filesystem search overlapped [the first reversed trial](reverse-0.json). Its 43.53 second activation is included. Omitting that pair still leaves the smaller team slower on mean activation, selection to signature, selection to completion and total wall time. These few observations on a busy machine do not estimate a universal optimum.

Each launch records host pressure and [Linux process accounting](../../tools/occupancy/measure.py). The four launches per arm accumulated 135.35 and 130.52 CPU seconds respectively across accounted processes. Maximum single-process RSS was 686,092 and 689,736 KiB. This is not simultaneous memory across all Chromium processes. CPU time, context switches, I/O block counts and runtime peaks stay separate from elapsed time.

## Numerical scope

The [compiled relation](../obligations/occupancy.mjs) counts the caller once. The proof team is bounded by the routed width and the numerical team. The alternative is the largest numerical team at minimum excess possible runnable demand over reported hardware concurrency. This is an endpoint to measure. The formula cannot show how often all positions run simultaneously.

| Fresh 48-position probe | [Released](control-prefill.json) | [Candidate](candidate-prefill.json) |
| --- | ---: | ---: |
| Numerical workers | 12 | 6 |
| Possible additional proof peers | 7 | 5 |
| Reader bytes | 4,743,311,484 | 4,743,311,484 |
| Routed multiply-accumulates | 47,135,588,352 | 47,135,588,352 |
| Routed columns | 44,952 | 44,952 |
| Runtime peak bytes | 2,921,844,792 | 2,888,425,408 |
| Pinned and drained operands | 11,731 | 11,731 |
| Elapsed seconds | 21.21 | 22.98 |

On a separate 75-position generation probe, the [release](control-stream.json) and [candidate](candidate-stream.json) produced the same 13 tokens, including Markdown fences around the requested bare expression. This verifies output agreement and leaves a formatting error. The two probes recorded 7,948,120,594 and 7,933,047,314 reader bytes respectively, with 85,714,796,544 routed multiply-accumulates each. The nine-case sequences used zero reader bytes on exact repeats. The candidate required 17,752,064 more reader bytes for the final prefill than the control after intervening requests.

Both arms share one [comparison binding](binding.json) with distinct original and derived reader addresses. Each effective worker count is checked in Chromium and independently bound to its provider identity. The [settlement](../../tools/occupancy/settle.mjs) checks the nine lifecycle cases, replay reads, numerical samples, generation and rejected damaged or missing dependencies. Reader bytes measure requests to the checkpoint reader. They do not establish disk traffic.

## Reproduction

The [streaming bundle builder](../offline/README.md) and scheduler comparison use the same image coordinates. The [projection](projection.json) compares the streamed checkpoint to existing physical ranges. Packaging does not change the launch measurements. The [receipt](equivalence.json) binds both to the previously verified offline application.

```sh
node tools/occupancy/settle.mjs prism/occupancy
bash tools/occupancy/qualify.sh "$WLLAMA" "$MODEL_FOLDER" "$EMPTY_WORK" "$CHECKPOINT_DIR"
```

The second command needs the [prepared browser toolchain](../shell/README.md), Linux job accounting, a matching provider for replay of this hardware grant and access to Prism Console. Only dependency IDs, edges and content addresses are submitted.
