"""Extract only the public qualification events, excluding host paths and process metadata."""
from pathlib import Path
import sys

source, target = map(Path,sys.argv[1:])
target.mkdir(exist_ok=True)
(target/'reverse').mkdir(exist_ok=True)
for tag in ('board','pressure','save','resume','corrupt','previous','candidate','reverse/previous','reverse/candidate'):
    name = tag+'.log'
    events = []
    for line in (source/name).read_text().splitlines():
        if line.startswith(('qemu-system-', 'Traceback ')):
            break
        events.append(line)
    if not events or not events[-1].startswith('FAIL ' if tag=='corrupt' else 'DONE requests '):
        raise ValueError(('incomplete guest trace',name))
    (target/name).write_text('\n'.join(events)+'\n')
for tag in ('previous','candidate','reverse/previous','reverse/candidate'):
    name = tag+'.out'
    (target/name).write_bytes((source/name).read_bytes())
