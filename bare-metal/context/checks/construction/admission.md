# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.119 | 14.42 | 74.15 | 0.117 |
| ARM64 VM | control | candidate | 0.089 | 12.10 | 72.00 | 0.117 |
| ARM64 VM | candidate | control | 0.173 | 16.64 | 68.20 | 0.136 |
| ARM64 VM | candidate | candidate | 0.152 | 17.06 | 80.94 | 0.110 |
| Native | candidate | control | — | 5.00 | 19.12 | 0.496 |
| Native | candidate | candidate | — | 5.90 | 23.35 | 0.401 |
| Native | control | control | — | 4.83 | 19.80 | 0.468 |
| Native | control | candidate | — | 4.81 | 18.62 | 0.507 |

Each complete trajectory matched 1,986,560 scores by ordered digest.

| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| Native | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,760,504 | 7,900,936 |
| Native | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 21 | 139,456 | 62,914,560 | 3,104,352 | 2,906,720 |
| [adjacent](adjacent.log) | 22 | 1,187,456 | 62,914,560 | 3,104,352 | 2,907,296 |
| [matrix](matrix.log) | 83 | 64,832,672 | 62,914,560 | 3,104,352 | 3,225,216 |
| [split](split.log) | 85 | 66,928,672 | 62,914,560 | 3,104,352 | 69,503,840 |
| [pressure](pressure.log) | 420 | 418,008,672 | 62,914,560 | 3,104,352 | 96,066,976 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 843,200 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 645,664 bytes. The difference was 197,536 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 1,024 | 153,421,132 | 153,767,904 | 1,646,198,784 | 10,528,153 |
| control | candidate | 1,024 | 153,421,132 | 153,774,048 | 1,646,198,784 | 11,544,915 |
| candidate | control | 1,024 | 153,407,308 | 153,758,496 | 1,646,198,784 | 10,283,791 |
| candidate | candidate | 1,024 | 153,407,308 | 153,767,712 | 1,646,198,784 | 11,585,227 |
