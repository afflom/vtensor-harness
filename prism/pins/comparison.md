# Browser comparison

Each fresh worker evaluated 48 uncached positions and generated 1 token. Each adjacent pair contains both workers. The second sequence reverses the starting worker.

| Run | Ready | Inference | Launch through delivery |
| --- | ---: | ---: | ---: |
| 1 · Worker lookup | 14.79 s | 44.72 s | 60.61 s |
| 2 · Previous | 15.34 s | 43.77 s | 59.87 s |
| 3 · Previous | 15.91 s | 42.62 s | 59.18 s |
| 4 · Worker lookup | 14.95 s | 38.14 s | 53.71 s |
| 5 · Previous | 14.96 s | 45.27 s | 60.96 s |
| 6 · Worker lookup | 15.46 s | 42.54 s | 58.63 s |
| 7 · Worker lookup | 16.12 s | 53.80 s | 70.64 s |
| 8 · Previous | 17.72 s | 48.82 s | 67.28 s |
| Mean · Worker lookup | 15.33 s | 44.80 s | 60.90 s |
| Mean · Previous | 15.98 s | 45.12 s | 61.83 s |

Mean inference time changed by -0.7%. Worker lookup finished inference sooner in 2 of 4 pairs. These local Chromium measurements include host contention and exclude online model discovery and download.

| Worker | Shortest inference | Longest inference | Mean materialization | Mean leaf hashing |
| --- | ---: | ---: | ---: | ---: |
| Worker lookup | 38.14 s | 53.80 s | 19.04 s | 6.05 s |
| Previous | 42.62 s | 48.82 s | 19.27 s | 5.95 s |

Materialization includes leaf hashing and placement. These intervals fall inside elapsed time and should never be added to it.

Page replies to expert selection requests fell from 1,443 to 120 per fresh worker (91.7% fewer). This counts messages at the browser worker boundary. The worker received 983,040 catalog bytes against 1,007,616 reserved. The page still checked the ordered confirmations.

All runs used 12 workers, read 4,743,311,484 source bytes and disclosed at most 3,604,480 transport bytes at once. The candidate placed 4,702,642,176 expert bytes before the joins. Indexed row reads accounted for 40,669,308 source bytes.

Copies into the pool averaged 1.42 s per candidate run, including row placement. Both builds include expert placement in materialization time. The measurements do not establish peak browser process memory.

[Run data](pairs.json) · [Control revision and graph](control.json) · [Ownership](README.md)
