# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.133 | 18.09 | 89.57 | 0.098 |
| ARM64 VM | control | candidate | 0.167 | 18.13 | 73.75 | 0.126 |
| ARM64 VM | candidate | control | 0.210 | 21.48 | 91.74 | 0.100 |
| ARM64 VM | candidate | candidate | 0.108 | 17.16 | 108.76 | 0.076 |
| Native | candidate | control | — | 4.67 | 18.64 | 0.501 |
| Native | candidate | candidate | — | 4.85 | 18.13 | 0.527 |
| Native | control | control | — | 5.58 | 20.53 | 0.468 |
| Native | control | candidate | — | 4.39 | 17.28 | 0.543 |

Each complete trajectory matched 1,986,560 scores by ordered digest.

| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| Native | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,778,164 | 7,883,276 |
| Native | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,841,672 | 7,819,768 |
| Native | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 21 | 151,360 | 62,914,560 | 3,104,352 | 2,906,720 |
| [adjacent](adjacent.log) | 22 | 1,199,360 | 62,914,560 | 3,104,352 | 2,907,296 |
| [matrix](matrix.log) | 83 | 64,844,576 | 62,914,560 | 3,104,352 | 3,225,216 |
| [split](split.log) | 85 | 66,940,576 | 62,914,560 | 3,104,352 | 69,503,840 |
| [pressure](pressure.log) | 420 | 418,020,576 | 62,914,560 | 3,104,352 | 96,077,728 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 855,104 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 657,568 bytes. The difference was 197,536 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 1,024 | 153,421,168 | 153,777,120 | 1,646,198,784 | 15,668,334 |
| control | candidate | 1,024 | 153,421,168 | 153,777,120 | 1,646,198,784 | 11,287,125 |
| candidate | control | 1,024 | 153,421,168 | 153,777,120 | 1,646,198,784 | 15,253,531 |
| candidate | candidate | 1,024 | 153,421,168 | 153,777,120 | 1,646,198,784 | 18,408,487 |
