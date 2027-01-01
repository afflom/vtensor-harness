# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.090 | 13.04 | 54.40 | 0.169 |
| ARM64 VM | control | candidate | 0.082 | 11.08 | 63.25 | 0.134 |
| ARM64 VM | candidate | control | 0.112 | 12.37 | 66.64 | 0.129 |
| ARM64 VM | candidate | candidate | 0.099 | 14.18 | 71.32 | 0.122 |
| Native | candidate | control | — | 3.78 | 18.17 | 0.486 |
| Native | candidate | candidate | — | 5.51 | 19.42 | 0.503 |
| Native | control | control | — | 4.82 | 17.72 | 0.543 |
| Native | control | candidate | — | 4.18 | 18.26 | 0.497 |

Each complete trajectory matched 1,986,560 scores by ordered digest.

| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| Native | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,837,656 | 7,823,784 |
| Native | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,841,672 | 7,819,768 |
| Native | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 21 | 139,264 | 62,914,560 | 3,104,352 | 2,906,720 |
| [adjacent](adjacent.log) | 22 | 1,187,264 | 62,914,560 | 3,104,352 | 2,907,296 |
| [matrix](matrix.log) | 83 | 64,832,480 | 62,914,560 | 3,104,352 | 3,225,216 |
| [split](split.log) | 85 | 66,928,480 | 62,914,560 | 3,104,352 | 69,503,840 |
| [pressure](pressure.log) | 420 | 418,008,480 | 62,914,560 | 3,104,352 | 96,077,216 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 843,008 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 645,472 bytes. The difference was 197,536 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 1,024 | 153,421,132 | 153,771,488 | 1,646,198,784 | 7,988,644 |
| control | candidate | 1,024 | 153,421,132 | 153,768,416 | 1,646,198,784 | 9,373,116 |
| candidate | control | 1,024 | 153,421,132 | 153,770,464 | 1,646,198,784 | 10,253,620 |
| candidate | candidate | 1,024 | 153,421,132 | 153,774,176 | 1,646,198,784 | 12,672,099 |
