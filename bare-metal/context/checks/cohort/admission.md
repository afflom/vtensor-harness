# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.209 | 19.76 | 95.56 | 0.092 |
| ARM64 VM | control | candidate | 0.115 | 18.76 | 94.84 | 0.092 |
| ARM64 VM | candidate | control | 0.176 | 19.67 | 81.99 | 0.112 |
| ARM64 VM | candidate | candidate | 0.135 | 20.27 | 100.94 | 0.087 |
| Native | candidate | control | — | 4.09 | 16.39 | 0.569 |
| Native | candidate | candidate | — | 4.58 | 18.44 | 0.505 |
| Native | control | control | — | 4.74 | 18.45 | 0.511 |
| Native | control | candidate | — | 4.07 | 16.01 | 0.586 |

Each complete trajectory matched 1,986,560 scores by ordered digest.

| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| Native | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,002,878,548 | 6,782,892 |
| Native | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 21 | 149,664 | 62,914,560 | 3,104,352 | 2,906,720 |
| [adjacent](adjacent.log) | 22 | 1,197,664 | 62,914,560 | 3,104,352 | 2,907,296 |
| [matrix](matrix.log) | 83 | 64,842,880 | 62,914,560 | 3,104,352 | 3,225,216 |
| [split](split.log) | 85 | 66,938,880 | 62,914,560 | 3,104,352 | 69,503,840 |
| [pressure](pressure.log) | 420 | 418,018,880 | 62,914,560 | 3,104,352 | 96,065,440 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 853,408 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 655,872 bytes. The difference was 197,536 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 1,024 | 153,421,168 | 153,777,120 | 1,646,198,784 | 14,312,757 |
| control | candidate | 1,024 | 153,421,168 | 153,773,024 | 1,646,198,784 | 15,107,889 |
| candidate | control | 1,024 | 153,421,168 | 153,777,120 | 1,646,198,784 | 12,343,932 |
| candidate | candidate | 1,024 | 153,421,168 | 153,773,024 | 1,646,198,784 | 18,108,273 |
