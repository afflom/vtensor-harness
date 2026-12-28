# Operand continuity across projection programs

Run either command in the [download](../README.md) with the local Qwen checkpoint. Each run evaluates the same six input positions, persists an independently addressed successor, releases the writer and its projection instance, and admits a different implementation with fresh authority. The consumer restores the state and computes one new position. The control repeats that restore with a new, empty operand owner. Both consumers share the open checkpoint and its verification evidence. No activation cache survives the handoff.

| Writer → reader | Rows | Admission (ms) | Link within admission (ms) | Restore (s) | Next position (s) | Release (ms) | Total (s) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Compiled → grouped](operand-handoff.json) | Retained | 35.4 | 5.7 | 0.680 | 3.107 | 1.9 | 3.834 |
| Compiled → grouped | Empty | 43.9 | 8.3 | 0.962 | 6.321 | 1.9 | 7.339 |
| [Grouped → compiled](operand-reverse.json) | Retained | 37.6 | 5.5 | 0.744 | 2.929 | 1.8 | 3.725 |
| Grouped → compiled | Empty | 43.7 | 8.2 | 0.892 | 5.979 | 2.0 | 6.927 |

Each restore consumed 66,341,945 bytes of state with zero checkpoint reads and zero projection products. The writer left 3,163,971,584 resident operand bytes. Retention reduced next-position checkpoint traffic from 2,250,774,432 to 130,007,040 bytes in both directions. Every reader performed 1,475 products, selected token 984 and matched the reference digest over all 248,320 scores and the successor address.

## What is shared

The [proof generator](../tools/operand-proofs.mjs) derives the codec views from the lowering definitions and checks the authorized binaries against numerical witnesses and linked row strides. The [linker](../src/prism/operand-link.mjs) imports storage from the owner. Each guest has a private, charged prefix which is cleared at release. Rows outside that prefix retain their addresses. A new guest needs its own execution and storage authorization. Matching dimensions alone grant no access. The witnesses cover the tested contracts and inputs, without proving equivalence for arbitrary programs.

## Reading the costs

These are single observations in each direction on a shared host during other numerical trials. They cannot establish a speed change between releases. The operand owner remains alive in one process. Its memory is released before the empty control. Checkpoint traffic includes authentication reads and does not measure physical disk I/O. The writer, initial source preparation and persistence are recorded separately. Reader total includes authorization, linking, restore, continuation, instrumentation and release. The OpenTelemetry attributes expose overlapping component costs such as verification within installation. Adding them to total would double count them.

The decision compares observed elapsed times and capacity reservations after both trials. It does not predict unknown future demand or charge for other possible uses of idle memory between requests. Neither a server restart nor a live browser chat was timed here. The [separate text comparison](linked-text.json) also checks reopening a prior saved conversation in the new browser-target module under Node.
