# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.225 | 30.97 | 95.64 | 0.108 |
| ARM64 VM | control | candidate | 0.103 | 15.22 | 93.35 | 0.090 |
| ARM64 VM | candidate | control | 0.097 | 15.98 | 65.26 | 0.142 |
| ARM64 VM | candidate | candidate | 0.182 | 20.28 | 73.90 | 0.131 |
| Native | candidate | control | — | 4.60 | 21.56 | 0.413 |
| Native | candidate | candidate | — | 4.95 | 18.39 | 0.521 |
| Native | control | control | — | 10.49 | 28.18 | 0.396 |
| Native | control | candidate | — | 7.63 | 29.01 | 0.327 |

Each complete trajectory matched 1,986,560 scores by ordered digest.

| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| Native | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,837,656 | 7,823,784 |
| Native | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,837,656 | 7,823,784 |
| Native | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 21 | 144,576 | 62,914,560 | 3,104,352 | 2,906,720 |
| [adjacent](adjacent.log) | 22 | 1,192,576 | 62,914,560 | 3,104,352 | 2,907,296 |
| [matrix](matrix.log) | 83 | 64,837,792 | 62,914,560 | 3,104,352 | 3,225,216 |
| [split](split.log) | 85 | 66,933,792 | 62,914,560 | 3,104,352 | 69,503,840 |
| [pressure](pressure.log) | 420 | 418,013,792 | 62,914,560 | 3,104,352 | 96,077,216 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 848,320 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 650,784 bytes. The difference was 197,536 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 1,024 | 153,421,168 | 153,773,024 | 1,646,198,784 | 15,661,964 |
| control | candidate | 1,024 | 153,421,132 | 153,770,464 | 1,646,198,784 | 15,644,028 |
| candidate | control | 1,024 | 153,421,168 | 153,773,024 | 1,646,198,784 | 11,100,772 |
| candidate | candidate | 1,024 | 153,421,132 | 153,778,144 | 1,646,198,784 | 11,422,440 |
