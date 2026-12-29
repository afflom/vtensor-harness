"""Sample a Prism service through idle, including charges for exited workers."""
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
    # RSS counts a file page in every process mapping it. PSS apportions
    # that page among its mappings. The cgroup charge is a separate metric.
    pss = next(int(line.split()[1]) * 1024 for line in (base / 'smaps_rollup').read_text().splitlines()
               if line.startswith('Pss:'))
    return dict(process=stats[1], startedTicks=int(stats[21]), pssBytes=pss,
                cpuSeconds=(int(stats[13]) + int(stats[14])) / os.sysconf('SC_CLK_TCK'),
                majorFaults=int(stats[11]), **status, **io)


def accounting(group):
    def fields(name):
        return dict(line.split() for line in (group / name).read_text().splitlines())
    memory = fields('memory.stat')
    return dict(cpuMicros=int(fields('cpu.stat')['usage_usec']),
                chargedBytes=int((group / 'memory.current').read_text()),
                anonBytes=int(memory['anon']), fileBytes=int(memory['file']),
                majorFaults=int(memory['pgmajfault']))


def snapshot(group):
    records = []
    departed = 0
    for pid in (group / 'cgroup.procs').read_text().split():
        try:
            records.append(sample(pid))
        except (FileNotFoundError, ProcessLookupError):
            # A private worker can exit between any two procfs reads.
            # Its CPU is still charged in cpu.stat. Never count it as idle.
            departed += 1
    return dict(resources=records, departedDuringSample=departed,
                pssBytes=sum(r['pssBytes'] for r in records), service=accounting(group))


def concurrent(group, origin, interval):
    """Bracket one complete client trial, including process startup and cancellation."""
    first = snapshot(group)
    started = time.monotonic()
    peaks = dict(peakPssBytes=first['pssBytes'], peakChargedBytes=first['service']['chargedBytes'],
                 peakAnonBytes=first['service']['anonBytes'])
    departed = first['departedDuringSample']
    samples = 1
    with subprocess.Popen(['node', 'tools/check-concurrent.mjs', origin],
                          stdout=subprocess.PIPE, text=True) as client:
        try:
            while True:
                try:
                    output, _ = client.communicate(timeout=interval)
                except subprocess.TimeoutExpired:
                    output = None
                current = snapshot(group)
                samples += 1
                departed += current['departedDuringSample']
                peaks['peakPssBytes'] = max(peaks['peakPssBytes'], current['pssBytes'])
                for label, field in [('peakChargedBytes', 'chargedBytes'), ('peakAnonBytes', 'anonBytes')]:
                    peaks[label] = max(peaks[label], current['service'][field])
                if output is not None:
                    break
        finally:
            if client.poll() is None:
                client.terminate()
        if client.returncode:
            raise subprocess.CalledProcessError(client.returncode, client.args)
    result = json.loads(output)
    delta = {name: current['service'][name] - first['service'][name]
             for name in ('cpuMicros', 'majorFaults')}
    result['observed'] = dict(listener='isolated systemd service', samples=samples,
                              coverage='Before client launch through idle. Sampled peaks are lower bounds.',
                              wallSeconds=time.monotonic() - started, departedDuringSample=departed,
                              **peaks, **delta)
    return result


if __name__ == '__main__':
    interval = float(sys.argv[1])
    model = json.loads((Path(__file__).resolve().parents[1] / 'prism/harness-model.json').read_text())
    api = model['facets']['api']['native']
    service = model['facets']['desiredState']['identity']['name'] + '.service'
    port = api['port']
    # An isolated qualification unit can run beside a live installation.
    # Attribute its worker charges only to the unit listening on that port.
    trial = len(sys.argv) == 5 and sys.argv[4] == '--concurrent'
    if trial or len(sys.argv) == 4:
        service, port = sys.argv[2], int(sys.argv[3])
        if not service.endswith('.service') or service.startswith('-') or '/' in service:
            raise ValueError('Expected a service unit name')
        pid = int(subprocess.check_output(['systemctl', '--user', 'show', '--value', '-p', 'MainPID', service]))
        args = (Path('/proc') / str(pid) / 'cmdline').read_bytes().split(b'\0')
        if args[1:] != [b'--port', str(port).encode(), b'']:
            raise RuntimeError('Service and observation endpoint disagree')
    elif len(sys.argv) != 2:
        raise ValueError('Expected interval and optional service and port')
    url = f"http://{api['host']}:{port}{api['routes']['health']}"
    control = subprocess.check_output(['systemctl', '--user', 'show', '--value', '-p', 'ControlGroup', service],
                                      text=True).strip()
    if not control.startswith('/') or control == '/':
        raise RuntimeError('Missing service accounting domain')
    group = Path('/sys/fs/cgroup') / control[1:]
    if trial:
        print(json.dumps(concurrent(group, f"http://{api['host']}:{port}", interval), indent=2))
        sys.exit(0)
    while True:
        with urlopen(url) as response:
            state = json.load(response)
        print(json.dumps(dict(time=time.time(), modelKappa=state['modelKappa'], state=state['providerState'],
                              queued=state['queued'], progress=state['progress'], workers=state['workers'],
                              grants=[s['workers'] for s in state['sequences']], sequences=state['sequences'],
                              **snapshot(group))), flush=True)
        if not state['busy']:
            break
        time.sleep(interval)
