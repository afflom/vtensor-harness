# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.088 | 11.97 | 56.92 | 0.156 |
| ARM64 VM | control | candidate | 0.085 | 9.94 | 49.68 | 0.176 |
| ARM64 VM | candidate | control | 0.083 | 9.92 | 53.32 | 0.161 |
| ARM64 VM | candidate | candidate | 0.075 | 10.66 | 46.86 | 0.193 |
| Native | candidate | control | — | 3.50 | 13.95 | 0.670 |
| Native | candidate | candidate | — | 3.83 | 15.26 | 0.612 |
| Native | control | control | — | 3.47 | 14.12 | 0.657 |
| Native | control | candidate | — | 4.09 | 17.89 | 0.507 |

Each complete trajectory matched 1,986,560 scores by ordered digest.

| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| Native | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,837,656 | 7,823,784 |
| Native | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 17,993,537,732 | 16,123,708 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 23 | 282,080 | 62,914,560 | 3,104,352 | 4,887,648 |
| [adjacent](adjacent.log) | 24 | 1,330,016 | 62,914,560 | 3,104,352 | 4,888,288 |
| [matrix](matrix.log) | 84 | 64,206,176 | 62,914,560 | 3,104,352 | 4,926,688 |
| [split](split.log) | 87 | 67,349,984 | 62,914,560 | 3,104,352 | 71,207,104 |
| [pressure](pressure.log) | 422 | 418,408,544 | 62,914,560 | 3,104,352 | 97,793,152 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 1,264,512 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 1,065,952 bytes. The difference was 198,560 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 993,280 | 156,163,312 | 156,624,384 | 1,646,198,784 | 5,840,316 |
| control | candidate | 1,024 | 155,267,024 | 155,631,104 | 1,646,198,784 | 7,970,816 |
| candidate | control | 993,280 | 156,163,312 | 156,624,384 | 1,646,198,784 | 5,839,033 |
| candidate | candidate | 1,024 | 155,267,024 | 155,631,104 | 1,646,198,784 | 7,888,089 |
