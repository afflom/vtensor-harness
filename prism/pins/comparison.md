# Browser comparison

Each fresh worker evaluated 48 uncached positions and generated 1 token. Each adjacent pair contains both workers. The second sequence reverses the starting worker.

| Run | Ready | Inference | Launch through delivery |
| --- | ---: | ---: | ---: |
| 1 · Early placement | 20.12 s | 56.18 s | 77.44 s |
| 2 · Previous | 15.24 s | 49.72 s | 65.64 s |
| 3 · Previous | 16.47 s | 48.70 s | 65.95 s |
| 4 · Early placement | 19.63 s | 53.18 s | 73.59 s |
| 5 · Previous | 16.43 s | 48.13 s | 65.78 s |
| 6 · Early placement | 16.30 s | 39.13 s | 56.07 s |
| 7 · Early placement | 13.91 s | 38.34 s | 52.84 s |
| 8 · Previous | 16.02 s | 45.72 s | 62.39 s |
| Mean · Early placement | 17.49 s | 46.71 s | 64.99 s |
| Mean · Previous | 16.04 s | 48.07 s | 64.94 s |

Mean inference time changed by -2.8%. Early placement finished inference sooner in 2 of 4 pairs. These local Chromium measurements include host contention and exclude online model discovery and download.

All runs used 12 workers, read 4,743,311,484 source bytes and disclosed at most 3,604,480 transport bytes at once. The candidate placed 4,702,642,176 expert bytes before the joins. Indexed row reads accounted for 40,669,308 source bytes.

Copies into the pool averaged 1.46 s per candidate run, including row placement. The expert portion is included in the candidate’s materialization timer. The previous timer excluded it. The measurements do not establish peak browser process memory.

[Run data](pairs.json) · [Control revision and graph](control.json) · [Ownership](README.md)
