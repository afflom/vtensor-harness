# Browser projection grants across checkpoint files

**Decision — retain the deployed worker.** The candidate groups 120 independently sealed dictionaries into 40 messages. In the independent comparison, both workloads took longer. The [public measurements](prices.json) preserve every launch.

## Reader ownership

The [Prism relation](../obligations/shard-grant.mjs) admits a coordinate only while its reader binding is current, the projection is indexed, its interval is contained and its family coordinate is unique. The [compiler](../../tools/shard-grant/lower.mjs) reuses spans from the checkpoint header index. Each reader holds its own file and object bindings. Each grant covers its own file, extent, coordinates, dictionary seal and authority ordinal. Equal offsets in separate files are independent. Replacing a file object within the same reader fails admission.

The reader may disclose a later projection's immutable dictionary before its activation is ready. Only the initial selection is supplied. Subsequent selections require their own offsets and verification. The worker checks per-file overlap and consumes dedicated transferred buffers. All nine lifecycle cases matched the control's usage, operand and score evidence. The later eight cases needed no additional dictionaries. Cancellation and recovery passed. A separate Python streaming fixture reproduced the reference function, including unwanted Markdown fences.

The scope of this evidence is one browser reader and its worker. Reader identity does not certify arbitrary cross-process transfers. Buffer ownership and dictionary seals do not establish numerical equivalence of different inputs.

## Timing and physical work

Each of two blocks paired four fresh launches per worker per workload, for 32 Chromium launches. The second block reversed workload order. The [protocol](protocol-graph.json) and [receipt](protocol.json) bind the first block and decision procedure before confirmation. Timings below are mean inference seconds. The decision also checks launch time and repeats the comparison with each adjacent pair withheld. Host load varied, especially in the first block.

| Workload | Independent control | Independent candidate | Combined control | Combined candidate |
| --- | ---: | ---: | ---: | ---: |
| 48 input positions, one generated | 21.014 | 23.194 | 30.204 | 34.308 |
| One input position, eight generated | 12.810 | 13.387 | 15.502 | 14.479 |

For prefill, 44 cross-file grants carried 360,448 dictionary bytes per candidate launch. The candidate used 226,492,416 bytes of advance reads for subsequent projections. Mean transport wait increased from 5.121 to 5.629 seconds. Wait overlaps other work. The measurements do not isolate the cause of the slowdown.

Both prefill paths read 4,743,311,484 bytes and requested 47,135,588,352 routed multiply-accumulates over 44,952 columns. Transport peaked at 3,604,480 bytes. Peak provider runtime occupancy was 2,921,844,776 bytes for the control and 2,921,844,792 for the candidate. Reader counts can include OS cache hits. Occupancy excludes browser internals. Trials used a local checkpoint and exclude discovery and download.

## Verification

From the repository root, run `node tools/shard-grant/verify.mjs prism/shard-grant public` and `node --test test/browser-shard-grant*.test.mjs`. The [decision graph](graph.json) and [Console receipt](equivalence.json) bind the evidence. Public replay checks the compiled contract, prices and deployed asset identity. Repeating inference needs the prepared Wllama source and local checkpoint. See [qualify.sh](../../tools/shard-grant/qualify.sh).
