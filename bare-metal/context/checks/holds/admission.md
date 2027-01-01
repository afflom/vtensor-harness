# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.285 | 14.43 | 64.82 | 0.139 |
| ARM64 VM | control | candidate | 0.105 | 17.61 | 75.30 | 0.121 |
| ARM64 VM | candidate | control | 0.095 | 11.31 | 53.24 | 0.167 |
| ARM64 VM | candidate | candidate | 0.077 | 11.83 | 57.12 | 0.155 |
| Native | candidate | control | — | 4.12 | 16.60 | 0.561 |
| Native | candidate | candidate | — | 4.82 | 21.17 | 0.428 |
| Native | control | control | — | 5.10 | 21.82 | 0.419 |
| Native | control | candidate | — | 5.96 | 19.33 | 0.524 |

Each complete trajectory matched 1,986,560 scores by ordered digest.

| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| Native | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,837,656 | 7,823,784 |
| Native | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,002,878,548 | 6,782,892 |
| Native | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,002,878,548 | 6,782,892 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 21 | 151,616 | 62,914,560 | 3,104,352 | 2,906,720 |
| [adjacent](adjacent.log) | 22 | 1,199,616 | 62,914,560 | 3,104,352 | 2,907,296 |
| [matrix](matrix.log) | 83 | 64,844,832 | 62,914,560 | 3,104,352 | 3,225,216 |
| [split](split.log) | 85 | 66,940,832 | 62,914,560 | 3,104,352 | 69,495,648 |
| [pressure](pressure.log) | 420 | 418,020,832 | 62,914,560 | 3,104,352 | 96,069,472 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 855,360 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 666,016 bytes. The difference was 189,344 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 1,024 | 153,421,168 | 153,785,248 | 1,646,198,784 | 10,223,251 |
| control | candidate | 1,024 | 153,421,168 | 153,785,248 | 1,646,198,784 | 10,440,003 |
| candidate | control | 1,024 | 153,421,168 | 153,785,248 | 1,646,198,784 | 8,537,814 |
| candidate | candidate | 1,024 | 153,335,472 | 153,705,504 | 1,646,198,784 | 8,227,688 |
