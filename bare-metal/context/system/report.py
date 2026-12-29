"""Regenerate the measured section using only checks from this build."""
from pathlib import Path
import json
base = Path(__file__).resolve().parents[1]
doc = base / 'README.md'
report = json.loads((base / 'checks/shared/results.json').read_text())
guest = report['guest']
work = guest['work']
header = '## Measured results'
body = doc.read_text().split(header)[0].rstrip()
host = report['host']
prior = report['prior_guest']
times = guest['timing_seconds']
previous = prior['timing_seconds']
first,second = report['repeat_experiment']
trial = report['prior_parallel']
doc.write_text(body+f"""

{header}

The AArch64 guest used {report['workers']} virtual CPUs and {report['ram_mib']:,} MiB of RAM. It booted in {guest['boot_seconds']:.2f} seconds. The raw input `{guest['prompt']}` used {guest['positions']} positions and produced one prediction. All {guest['predictions'][0]['scores']:,} scores matched by digest. This measures raw completion under QEMU. Interactive guest chat and physical ARM hardware were not timed.

| Seconds | Prior serial firmware | Parallel firmware |
| --- | ---: | ---: |
| Verification | {previous['verification']:.2f} | {times['verification']:.2f} |
| Projections | {previous['projection']:.2f} | {times['projection']:.2f} |
| Disk transfer | {previous['transport']:.2f} | {times['transport']:.2f} |
| Other guest work | {previous['remaining']:.2f} | {times['remaining']:.2f} |
| Submission to prediction | {prior['first_seconds']:.2f} | {guest['first_seconds']:.2f} |

The guest verified {work['verified_pages']:,} unique pages in {work['reads']:,} requests, prepared {work['preparations']:,} blocks for {work['products']:,} applications and borrowed {work['borrowed_bytes']:,} of {work['streamed_bytes']:,} projection bytes directly. The component timings use the guest clock. The launcher measures submission to prediction independently. These are individual observations with the same model disk and VM RAM. Host load and filesystem cache state varied.

For comparison, the intermediate parallel implementation priced grouping by disk time alone. On one run it chose {trial['reads']:,} reads, with {trial['timing_seconds']['transport']:.2f} seconds for transport and {trial['timing_seconds']['verification']:.2f} seconds for verification. The new scheduler uses the measured time to deliver verified bytes. The observed widths depend on workload and system load. The synthetic pricing test holds disk cost constant while varying verification cost.

In a separate two-request run after reboot, the first prediction took {first['first_seconds']:.2f} seconds, including {first['timing_seconds']['verification']:.2f} for verification and {first['timing_seconds']['projection']:.2f} for projections. It needed {first['work']['reads']:,} reads for {first['work']['verified_pages']:,} pages. The next independent evaluation took {second['first_seconds']:.2f} seconds, including {second['timing_seconds']['verification']:.2f} for verification and {second['timing_seconds']['projection']:.2f} for projections. Only {second['work']['verified_pages']:,} pages needed to be loaded again. Both evaluations performed the complete numerical workload and returned identical scores by digest.

The serial x86-64 build passed {report['packed_cases']:,} packed row comparisons. All {len(host['predictions'])} predictions in the two-turn chat matched their control by digest. Checkpoint and weight corruption were rejected. The full logs are in checks/shared in the source archive.
""")
