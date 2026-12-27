#!/usr/bin/env python3
"""Sample only the private child servers of a check-leaf-pressure.mjs run.

Start this alongside the comparison with the Node process ID. Each sample
contains cumulative Linux process counters and one RSS snapshot. Never
attribute these counters to a specific tensor or treat them as total reads.
"""
import json
import os
from pathlib import Path
import sys
import time


def sample(parent):
    while parent.is_dir():
        try:
            for child_list in parent.joinpath('task').glob('*/children'):
                for pid in child_list.read_text().split():
                    child = Path('/proc') / pid
                    if (child / 'comm').read_text().strip() != 'llama-server':
                        continue
                    fields = (child / 'stat').read_text().split()
                    io = dict(row.split(': ') for row in (child / 'io').read_text().splitlines())
                    yield dict(process=pid, at=time.time(), faults=int(fields[11]),
                               minor=int(fields[9]), cpuTicks=int(fields[13]) + int(fields[14]),
                               readBytes=int(io['read_bytes']),
                               rss=int(fields[23]) * os.sysconf('SC_PAGE_SIZE'))
        except (FileNotFoundError, ProcessLookupError):
            # The benchmark tears down a process between arms.
            pass
        time.sleep(1)


if __name__ == '__main__':
    for record in sample(Path('/proc') / str(int(sys.argv[1]))):
        print(json.dumps(record), flush=True)
