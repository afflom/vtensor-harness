# Admission and execution measurements

Each trial evaluates the same prompt. The elapsed columns start after activation. The rate covers the intervals following first text. Native times use the precision of the client log.

| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 0.137 | 23.53 | 103.74 | 0.087 |
| ARM64 VM | control | candidate | 0.211 | 26.66 | 122.79 | 0.073 |
| ARM64 VM | candidate | control | 0.316 | 17.27 | 107.57 | 0.078 |
| ARM64 VM | candidate | candidate | 0.187 | 20.13 | 88.94 | 0.102 |
| Native | candidate | control | — | 10.46 | 41.43 | 0.226 |
| Native | candidate | candidate | — | 6.65 | 37.25 | 0.229 |
| Native | control | control | — | 9.11 | 38.13 | 0.241 |
| Native | control | candidate | — | 8.59 | 39.20 | 0.229 |

Each complete trajectory matched 1,986,560 scores by ordered digest.

| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| ARM64 VM | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| ARM64 VM | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,009,530,516 | 130,924 |
| Native | candidate | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,002,875,880 | 6,785,560 |
| Native | candidate | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,060,400 | 8,601,040 |
| Native | control | control | 222,972,263 | 203,118,912 | 19,853,351 | 18,001,569,336 | 8,092,104 |
| Native | control | candidate | 222,972,263 | 203,118,912 | 19,853,351 | 18,002,016,828 | 7,644,612 |

## Private RAM and cold state

The immutable mapping and external storage are separate from guest private RAM. The physical column measures the available interval at admission. The last column measures peak heap extent.

| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [refusal](refusal.log) | 21 | 152,960 | 62,914,560 | 3,104,352 | 2,906,720 |
| [adjacent](adjacent.log) | 22 | 1,200,960 | 62,914,560 | 3,104,352 | 2,907,296 |
| [matrix](matrix.log) | 83 | 64,846,176 | 62,914,560 | 3,104,352 | 3,225,216 |
| [split](split.log) | 85 | 66,942,176 | 62,914,560 | 3,104,352 | 69,495,648 |
| [pressure](pressure.log) | 420 | 418,022,176 | 62,914,560 | 3,104,352 | 95,842,592 |

The split guest completed 2 positions in 2 intervals. Its score digest and published bytes match the first pressure request.

The readout cut left 856,704 bytes after its quoted charges. The smallest remaining interval above the aligned peak heap extent was 667,360 bytes. The difference was 189,344 bytes. These measurements span different phases. A grant for the declared intervals does not bound the whole heap.

## Ordered observation

The quote covers the output window. The peaks cover the partition across the whole trial. Reduction ticks include ranking and digest updates. They exclude the projection and team joins.

| First run | Image | Quoted bytes | Peak live bytes | Peak extent bytes | Verified bytes | Reduction ticks |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| control | control | 1,024 | 155,267,024 | 155,631,104 | 1,646,198,784 | 18,936,191 |
| control | candidate | 1,024 | 153,421,168 | 153,785,248 | 1,646,198,784 | 21,993,350 |
| candidate | control | 1,024 | 155,267,024 | 155,631,104 | 1,646,198,784 | 19,454,424 |
| candidate | candidate | 1,024 | 153,421,168 | 153,785,248 | 1,646,198,784 | 14,349,470 |
