# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.128 | 13.28 | 155.60 | 0.049 |
| ARM64 VM | control | candidate | 0.361 | 21.84 | 75.98 | 0.129 |
| ARM64 VM | candidate | control | 0.109 | 12.89 | 53.17 | 0.174 |
| ARM64 VM | candidate | candidate | 0.090 | 12.41 | 62.81 | 0.139 |
| Native | candidate | control | — | 4.88 | 18.57 | 0.511 |
| Native | candidate | candidate | — | 4.45 | 18.31 | 0.505 |
| Native | control | control | — | 4.32 | 17.17 | 0.545 |
| Native | control | candidate | — | 7.06 | 18.27 | 0.624 |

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
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 21 | 143,616 | 62,914,560 | 3,104,352 | 2,906,720 |
| [adjacent](adjacent.log) | 22 | 1,191,616 | 62,914,560 | 3,104,352 | 2,907,296 |
| [matrix](matrix.log) | 83 | 64,836,832 | 62,914,560 | 3,104,352 | 3,225,216 |
| [split](split.log) | 85 | 66,932,832 | 62,914,560 | 3,104,352 | 69,503,840 |
| [pressure](pressure.log) | 420 | 418,012,832 | 62,914,560 | 3,104,352 | 96,062,880 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 847,360 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 649,824 bytes. The difference was 197,536 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 1,024 | 153,407,308 | 153,768,416 | 1,646,198,784 | 22,436,757 |
| control | candidate | 1,024 | 153,421,132 | 153,777,632 | 1,646,198,784 | 11,106,975 |
| candidate | control | 1,024 | 153,421,132 | 153,770,464 | 1,646,198,784 | 8,967,092 |
| candidate | candidate | 1,024 | 153,421,132 | 153,770,464 | 1,646,198,784 | 10,301,874 |
