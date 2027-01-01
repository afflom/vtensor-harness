# Browser comparison

Each fresh worker evaluated 48 uncached positions and generated 1 token. Each adjacent pair contains both workers. The second sequence reverses the starting worker.

| Run | Ready | Inference | Launch through delivery |
| --- | ---: | ---: | ---: |
| 1 · Concurrent verification | 22.68 s | 62.08 s | 86.58 s |
| 2 · Previous | 22.94 s | 72.78 s | 96.80 s |
| 3 · Previous | 25.70 s | 82.53 s | 109.48 s |
| 4 · Concurrent verification | 33.62 s | 66.32 s | 101.43 s |
| 5 · Previous | 25.36 s | 57.11 s | 83.46 s |
| 6 · Concurrent verification | 22.16 s | 55.79 s | 78.83 s |
| 7 · Concurrent verification | 19.13 s | 48.80 s | 68.71 s |
| 8 · Previous | 16.42 s | 37.53 s | 54.72 s |
| Mean · Concurrent verification | 24.40 s | 58.25 s | 83.89 s |
| Mean · Previous | 22.60 s | 62.49 s | 86.11 s |

Mean inference time changed by -6.8%. Concurrent verification finished inference sooner in 3 of 4 pairs. These local Chromium measurements include host contention and exclude online model discovery and download.

| Worker | Shortest inference | Longest inference | Mean materialization | Mean summed hash time |
| --- | ---: | ---: | ---: | ---: |
| Concurrent verification | 48.80 s | 66.32 s | 21.26 s | 8.51 s |
| Previous | 37.53 s | 82.53 s | 25.81 s | 7.87 s |

Weight materialization finished sooner in 4 of 4 pairs. The final pair took 48.80 s for candidate inference and 37.53 s for the previous worker. Host load varied across trials.

Materialization includes reading, verification, transfers, waiting and placement. Hash time sums measured durations on individual lanes. They can overlap and cannot be added to elapsed time.

The candidate reserved 917,504 extra bytes of verifier linear memory. The number of additional verifier instances created per trial was 7, 7, 7, 7. Of 11,067 fresh checks, an average of 9,624 used another lane, transferring ownership of 4,089,446,400 bytes each way. This is logical buffer volume. Browser engine memory and internal copies were not measured.

Both workers received 120 page replies to expert selections and 983,040 packed catalog bytes per run. The page checked the ordered confirmations.

All runs used 12 numerical workers, read 4,743,311,484 source bytes and disclosed at most 3,604,480 transport bytes at once. The candidate placed 4,702,642,176 expert bytes before the joins. Indexed row reads accounted for 40,669,308 source bytes.

Copies into the pool averaged 2.29 s per candidate run, including row placement. Both builds include expert placement in materialization time. The measurements do not establish peak browser process memory.

[Run data](pairs.json) · [Control revision and graph](control.json) · [Ownership](README.md)
