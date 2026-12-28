# Operand continuity across projection programs

Run either command in the [download](../README.md) with the local Qwen checkpoint. Each run evaluates the same six input positions, persists an independently addressed successor, releases the writer and its projection instance, and admits a different implementation with fresh authority. The consumer restores the state and computes one new position. The control repeats that restore with a new, empty operand owner. Both consumers share the open checkpoint and its verification evidence. No activation cache survives the handoff.

| Writer → reader | Rows | Admission (ms) | Link within admission (ms) | Restore (s) | Next position (s) | Release (ms) | Total (s) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Compiled → grouped](operand-handoff.json) | Retained | 34.4 | 5.9 | 0.806 | 2.820 | 2.0 | 3.672 |
| Compiled → grouped | Empty | 43.4 | 7.8 | 0.934 | 4.323 | 2.1 | 5.313 |
| [Grouped → compiled](operand-reverse.json) | Retained | 32.8 | 6.1 | 0.788 | 2.916 | 1.6 | 3.748 |
| Grouped → compiled | Empty | 36.5 | 8.2 | 0.949 | 4.796 | 1.9 | 5.792 |

Each restore consumed 66,341,945 bytes of state with zero checkpoint reads and zero projection products. The writer left 3,143,000,064 resident operand bytes. Retention reduced next-position checkpoint traffic from 2,229,797,792 to 130,007,040 bytes in both directions. Every reader performed 1,465 products, selected token 984 and matched the reference digest over all 248,320 scores and the successor address.

## Changed demand

The [visibility relation](attention.md) removes ten unused query products per position while preserving all pooled keys. Both writers performed 8,635 products for six positions, down from 8,695. The [comparison driver](../tools/operand-handoff.mjs) checks that the performed and omitted products add up to the original demand and compares the full score digest and successor independently. The [release test](../test/operand-handoff.test.mjs) derives the expected difference separately from checkpoint geometry. OpenTelemetry records both counts.

Against the [v0.7.30 text trial](https://github.com/afflom/vtensor-harness/blob/decoder-v0.7.30/decoder/prism/linked-text.json), the [current CLI and browser module under Node](linked-text.json) each used 14,464 instead of 14,564 products and read 3,575,049,728 instead of 3,596,026,368 bytes on the same fresh completion. All four score digests, token IDs and successor addresses matched. The separate restored conversation also matched all three outputs and saved 100 products. These short runs do not measure full-context latency.

## What is shared

The [proof generator](../tools/operand-proofs.mjs) derives the codec views from the lowering definitions and checks the authorized binaries against numerical witnesses and linked row strides. The [linker](../src/prism/operand-link.mjs) imports storage from the owner. Each guest has a private, charged prefix which is cleared at release. Rows outside that prefix retain their addresses. A new guest needs its own execution and storage authorization. Matching dimensions alone grant no access. The witnesses cover the tested contracts and inputs, without proving equivalence for arbitrary programs.

## Reading the costs

These are single observations in each direction on a shared host during other numerical trials. They cannot establish a speed change between releases. The operand owner remains alive in one process. Its memory is released before the empty control. Checkpoint traffic includes authentication reads and does not measure physical disk I/O. The writer, initial source preparation and persistence are recorded separately. Reader total includes authorization, linking, restore, continuation, instrumentation and release. The OpenTelemetry attributes expose overlapping component costs such as verification within installation. Adding them to total would double count them.

The decision compares observed elapsed times and capacity reservations after both trials. It does not predict unknown future demand or charge for other possible uses of idle memory between requests. Neither a server restart nor a live browser chat was timed here. The [separate text comparison](linked-text.json) also checks reopening a prior saved conversation in the new browser-target module under Node.
