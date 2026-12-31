# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.659 | 78.21 | 257.95 | 0.039 |
| ARM64 VM | control | candidate | 2.226 | 42.62 | 227.35 | 0.038 |
| ARM64 VM | candidate | control | 0.141 | 38.93 | 178.51 | 0.050 |
| ARM64 VM | candidate | candidate | 0.184 | 35.81 | 169.06 | 0.053 |
| Native | candidate | control | — | 21.26 | 47.73 | 0.264 |
| Native | candidate | candidate | — | 19.06 | 54.27 | 0.199 |
| Native | control | control | — | 8.33 | 30.81 | 0.311 |
| Native | control | candidate | — | 8.51 | 31.87 | 0.300 |

Each complete trajectory matched 1,986,560 scores by ordered digest.

| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| Native | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,002,878,548 | 6,782,892 |
| Native | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,837,656 | 7,823,784 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 23 | 273,280 | 62,914,560 | 3,104,352 | 4,887,648 |
| [adjacent](adjacent.log) | 24 | 1,321,216 | 62,914,560 | 3,104,352 | 4,888,288 |
| [matrix](matrix.log) | 84 | 64,197,376 | 62,914,560 | 3,104,352 | 4,926,688 |
| [split](split.log) | 87 | 67,341,184 | 62,914,560 | 3,104,352 | 71,201,984 |
| [pressure](pressure.log) | 422 | 418,399,744 | 62,914,560 | 3,104,352 | 97,793,152 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 1,255,712 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 1,062,272 bytes. The difference was 193,440 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 1,024 | 155,267,024 | 155,631,104 | 1,646,198,784 | 28,177,300 |
| control | candidate | 1,024 | 155,267,024 | 155,631,104 | 1,646,198,784 | 22,570,349 |
| candidate | control | 1,024 | 155,181,328 | 155,551,360 | 1,646,198,784 | 20,720,440 |
| candidate | candidate | 1,024 | 155,267,024 | 155,631,104 | 1,646,198,784 | 22,063,123 |
