# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.121 | 14.09 | 75.29 | 0.114 |
| ARM64 VM | control | candidate | 0.133 | 18.58 | 80.30 | 0.113 |
| ARM64 VM | candidate | control | 0.094 | 12.51 | 62.23 | 0.141 |
| ARM64 VM | candidate | candidate | 0.082 | 14.38 | 64.02 | 0.141 |
| Native | candidate | control | — | 7.48 | 27.67 | 0.347 |
| Native | candidate | candidate | — | 4.44 | 20.91 | 0.425 |
| Native | control | control | — | 5.62 | 26.22 | 0.340 |
| Native | control | candidate | — | 5.76 | 24.85 | 0.367 |

Each complete trajectory matched 1,986,560 scores by ordered digest.

| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| Native | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,841,672 | 7,819,768 |
| Native | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,002,878,548 | 6,782,892 |
| Native | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,002,878,548 | 6,782,892 |
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,002,878,548 | 6,782,892 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 21 | 151,744 | 62,914,560 | 3,104,352 | 2,906,720 |
| [adjacent](adjacent.log) | 22 | 1,199,744 | 62,914,560 | 3,104,352 | 2,907,296 |
| [matrix](matrix.log) | 83 | 64,844,960 | 62,914,560 | 3,104,352 | 3,225,216 |
| [split](split.log) | 85 | 66,940,960 | 62,914,560 | 3,104,352 | 69,503,840 |
| [pressure](pressure.log) | 420 | 418,020,960 | 62,914,560 | 3,104,352 | 96,077,728 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 855,488 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 657,952 bytes. The difference was 197,536 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 1,024 | 153,421,168 | 153,785,248 | 1,646,198,784 | 12,326,442 |
| control | candidate | 1,024 | 153,421,168 | 153,777,120 | 1,646,198,784 | 12,148,753 |
| candidate | control | 1,024 | 153,335,472 | 153,705,504 | 1,646,198,784 | 9,822,366 |
| candidate | candidate | 1,024 | 153,335,472 | 153,694,240 | 1,646,198,784 | 10,905,761 |
