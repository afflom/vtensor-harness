# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.085 | 11.15 | 54.08 | 0.163 |
| ARM64 VM | control | candidate | 0.104 | 13.83 | 63.96 | 0.140 |
| ARM64 VM | candidate | control | 0.103 | 13.67 | 64.65 | 0.137 |
| ARM64 VM | candidate | candidate | 0.078 | 10.50 | 54.90 | 0.158 |
| Native | candidate | control | — | 4.14 | 15.54 | 0.614 |
| Native | candidate | candidate | — | 4.36 | 16.53 | 0.575 |
| Native | control | control | — | 5.17 | 22.65 | 0.400 |
| Native | control | candidate | — | 6.82 | 25.04 | 0.384 |

Each complete trajectory matched 1,986,560 scores by ordered digest.

| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| Native | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,841,672 | 7,819,768 |
| Native | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,841,672 | 7,819,768 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 23 | 274,368 | 62,914,560 | 3,104,352 | 4,887,648 |
| [adjacent](adjacent.log) | 24 | 1,322,304 | 62,914,560 | 3,104,352 | 4,888,288 |
| [matrix](matrix.log) | 84 | 64,198,464 | 62,914,560 | 3,104,352 | 4,926,688 |
| [split](split.log) | 87 | 67,342,272 | 62,914,560 | 3,104,352 | 71,201,984 |
| [pressure](pressure.log) | 422 | 418,400,832 | 62,914,560 | 3,104,352 | 97,793,152 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 1,256,800 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 1,063,360 bytes. The difference was 193,440 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 1,024 | 155,267,024 | 155,631,104 | 1,646,198,784 | 9,493,266 |
| control | candidate | 1,024 | 155,267,024 | 155,631,104 | 1,646,198,784 | 10,555,203 |
| candidate | control | 1,024 | 155,267,024 | 155,631,104 | 1,646,198,784 | 11,369,951 |
| candidate | candidate | 1,024 | 155,181,328 | 155,551,360 | 1,646,198,784 | 9,101,766 |
