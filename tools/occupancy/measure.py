"""Price unmodified release UI trials. Collect only reaped job counters."""
import json
import os
from pathlib import Path
import sys

root, folder, arm, dest = sys.argv[1:]
dest = Path(dest)
command = ['node', 'tools/headers/trial.mjs', root, folder, arm, str(dest)]
pid = os.posix_spawnp(command[0], command, os.environ)
child, status, usage = os.wait4(pid, 0)
if child != pid or os.waitstatus_to_exitcode(status):
    raise RuntimeError('Incomplete browser trial')
# Linux wait4 includes only accounted descendants. maxrss is the largest
# single process, not simultaneous browser memory. Leave block I/O in its
# native units. These counters never participate in the elapsed time sum.
keys = ['utime', 'stime', 'maxrss', 'minflt', 'majflt', 'nvcsw', 'nivcsw', 'inblock', 'oublock']
record = {key: getattr(usage, 'ru_' + key) for key in keys}
with dest.with_suffix('.usage.json').open('x') as out:
    json.dump(record, out, indent=2)
    out.write('\n')
