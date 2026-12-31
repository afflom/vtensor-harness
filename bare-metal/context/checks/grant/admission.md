# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.080 | 9.93 | 51.87 | 0.167 |
| ARM64 VM | control | candidate | 0.099 | 10.50 | 51.73 | 0.170 |
| ARM64 VM | candidate | control | 0.080 | 11.82 | 52.78 | 0.171 |
| ARM64 VM | candidate | candidate | 0.080 | 9.99 | 53.18 | 0.162 |
| Native | candidate | control | — | 3.57 | 14.40 | 0.646 |
| Native | candidate | candidate | — | 3.74 | 15.36 | 0.602 |
| Native | control | control | — | 3.67 | 14.86 | 0.626 |
| Native | control | candidate | — | 3.49 | 14.66 | 0.627 |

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
| [refusal](refusal.log) | 23 | 290,624 | 62,914,560 | 3,104,352 | 4,887,648 |
| [adjacent](adjacent.log) | 24 | 1,338,560 | 62,914,560 | 3,104,352 | 4,888,288 |
| [matrix](matrix.log) | 84 | 64,214,720 | 62,914,560 | 3,104,352 | 4,926,688 |
| [split](split.log) | 87 | 67,358,528 | 62,914,560 | 3,104,352 | 72,184,000 |
| [pressure](pressure.log) | 423 | 419,465,024 | 62,914,560 | 3,104,352 | 98,787,072 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 280,800 bytes after its quoted charges. The smallest remaining interval above the recorded peak heap extent was 97,616 bytes. The difference was 183,184 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.
