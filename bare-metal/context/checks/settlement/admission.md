# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.112 | 15.32 | 69.13 | 0.130 |
| ARM64 VM | control | candidate | 0.155 | 13.07 | 61.15 | 0.146 |
| ARM64 VM | candidate | control | 0.074 | 10.46 | 43.20 | 0.214 |
| ARM64 VM | candidate | candidate | 0.393 | 51.82 | 188.47 | 0.051 |
| Native | candidate | control | — | 3.46 | 13.55 | 0.694 |
| Native | candidate | candidate | — | 3.56 | 13.89 | 0.678 |
| Native | control | control | — | 3.31 | 15.20 | 0.589 |
| Native | control | candidate | — | 4.11 | 16.86 | 0.549 |

Each complete trajectory matched 1,986,560 scores by ordered digest.

| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| Native | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,837,656 | 7,823,784 |
| Native | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,839,444 | 7,821,996 |
| Native | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 21 | 137,056 | 62,914,560 | 3,104,352 | 2,906,720 |
| [adjacent](adjacent.log) | 22 | 1,185,056 | 62,914,560 | 3,104,352 | 2,907,296 |
| [matrix](matrix.log) | 83 | 64,830,272 | 62,914,560 | 3,104,352 | 3,225,216 |
| [split](split.log) | 85 | 66,926,272 | 62,914,560 | 3,104,352 | 69,503,840 |
| [pressure](pressure.log) | 420 | 418,006,272 | 62,914,560 | 3,104,352 | 96,077,216 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 840,800 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 643,264 bytes. The difference was 197,536 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 1,024 | 153,421,132 | 153,767,904 | 1,646,198,784 | 10,163,017 |
| control | candidate | 1,024 | 153,335,436 | 153,696,736 | 1,646,198,784 | 9,287,218 |
| candidate | control | 1,024 | 153,335,436 | 153,695,136 | 1,646,198,784 | 7,544,814 |
| candidate | candidate | 1,024 | 153,421,132 | 153,770,272 | 1,646,198,784 | 20,930,230 |
