"""Sample the installed worker until idle. Record counters only."""
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from urllib.request import urlopen


def sample(pid):
    base = Path('/proc') / str(pid)
    stats = (base / 'stat').read_text().split()
    status = {line.split(':')[0]: int(line.split()[1]) * 1024
              for line in (base / 'status').read_text().splitlines()
              if line.startswith(('VmRSS:', 'VmHWM:', 'RssAnon:', 'RssFile:', 'VmSwap:'))}
    io = {line.split(':')[0]: int(line.split()[1])
          for line in (base / 'io').read_text().splitlines()
          if line.startswith(('read_bytes:', 'write_bytes:'))}
    return dict(process=stats[1], cpuSeconds=(int(stats[13]) + int(stats[14])) / os.sysconf('SC_CLK_TCK'),
                majorFaults=int(stats[11]), **status, **io)


if __name__ == '__main__':
    interval = float(sys.argv[1])
    model = json.loads((Path(__file__).resolve().parents[1] / 'prism/harness-model.json').read_text())
    api = model['facets']['api']['native']
    service = model['facets']['desiredState']['identity']['name'] + '.service'
    url = f"http://{api['host']}:{api['port']}{api['routes']['health']}"
    pid = int(subprocess.check_output(['systemctl', '--user', 'show', '--value', '-p', 'MainPID', service]))
    children = Path(f'/proc/{pid}/task/{pid}/children')
    while True:
        with urlopen(url) as response:
            state = json.load(response)
        records = [sample(p) for p in [pid, *children.read_text().split()]]
        print(json.dumps(dict(time=time.time(), modelKappa=state['modelKappa'], state=state['providerState'],
                              queued=state['queued'], progress=state['progress'], resources=records)), flush=True)
        if not state['busy']:
            break
        time.sleep(interval)
