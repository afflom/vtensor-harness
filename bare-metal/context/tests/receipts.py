"""Extract only the public qualification events, excluding host paths and process metadata."""
from pathlib import Path
import sys

stream = sys.argv[3:] == ['--stream']
if not stream and len(sys.argv) != 3:
    raise ValueError('expected source target [--stream]')
source, target = map(Path,sys.argv[1:3])
target.mkdir(exist_ok=True)
if not stream:
    (target/'reverse').mkdir(exist_ok=True)
trials = ('previous','candidate')
tags = trials if stream else ('board','pressure','save','resume','corrupt','previous','candidate','reverse/previous','reverse/candidate')
for tag in tags:
    name = tag+'.log'
    events = []
    for line in (source/name).read_text().splitlines():
        if line.startswith(('qemu-system-', 'Traceback ')):
            break
        events.append(line)
    if not events or not events[-1].startswith('FAIL ' if tag=='corrupt' else 'DONE requests '):
        raise ValueError(('incomplete guest trace',name))
    (target/name).write_text('\n'.join(events)+'\n')
for tag in trials if stream else trials + ('reverse/previous','reverse/candidate'):
    name = tag+'.out'
    (target/name).write_bytes((source/name).read_bytes())
