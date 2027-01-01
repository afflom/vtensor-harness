# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.100 | 16.77 | 66.05 | 0.142 |
| ARM64 VM | control | candidate | 0.096 | 13.35 | 76.33 | 0.111 |
| ARM64 VM | candidate | control | 0.128 | 17.48 | 90.24 | 0.096 |
| ARM64 VM | candidate | candidate | 0.097 | 20.63 | 101.23 | 0.087 |
| Native | candidate | control | — | 4.62 | 22.71 | 0.387 |
| Native | candidate | candidate | — | 5.84 | 23.91 | 0.387 |
| Native | control | control | — | 5.97 | 21.43 | 0.453 |
| Native | control | candidate | — | 4.56 | 22.06 | 0.400 |

Each complete trajectory matched 1,986,560 scores by ordered digest.

| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| Native | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,002,878,548 | 6,782,892 |
| Native | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,766,652 | 7,894,788 |
| Native | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,749,336 | 7,912,104 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 21 | 137,056 | 62,914,560 | 3,104,352 | 2,906,720 |
| [adjacent](adjacent.log) | 22 | 1,185,056 | 62,914,560 | 3,104,352 | 2,907,296 |
| [matrix](matrix.log) | 83 | 64,830,272 | 62,914,560 | 3,104,352 | 3,225,216 |
| [split](split.log) | 85 | 66,926,272 | 62,914,560 | 3,104,352 | 69,503,840 |
| [pressure](pressure.log) | 420 | 418,006,272 | 62,914,560 | 3,104,352 | 96,066,976 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 840,800 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 643,264 bytes. The difference was 197,536 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 1,024 | 153,421,132 | 153,777,632 | 1,646,198,784 | 10,778,273 |
| control | candidate | 1,024 | 153,421,132 | 153,770,464 | 1,646,198,784 | 12,839,061 |
| candidate | control | 1,024 | 153,421,132 | 153,777,632 | 1,646,198,784 | 16,073,761 |
| candidate | candidate | 1,024 | 153,421,132 | 153,775,584 | 1,646,198,784 | 15,854,666 |
