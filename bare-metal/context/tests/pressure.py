"""Repeat the actual continuity workload with room for half its first live page set."""
from pathlib import Path
import argparse
import json
import re
import subprocess
import sys

from continuity import validate_schedule

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('directory', type=Path)
parser.add_argument('--launcher', type=Path)
parser.add_argument('--matched', type=Path)
parser.add_argument('--check-only', action='store_true')
args = parser.parse_args()
dest = args.directory.resolve()
control = (dest/'board.log').read_text()
page = json.loads((root/'.local/system/graph.json').read_text())['page']

def number(pattern, trace):
    return int(re.search(pattern, trace, re.M)[1])

def predictions(trace):
    return re.findall(r'^prediction (.+)$', trace, re.M)

ram = number(r'^PHYSICAL ram_bytes (\d+)', control)
capacity = number(r'capacity_before (\d+)', control)
resident = number(r'resident_pages (\d+)', control)
# This is a pressure test, never a sizing policy in the provider.
if args.matched is None:
    mib = (ram - (capacity-resident//2)*page) // (1<<20)
else:
    # Use exactly the recorded grant, not a second rounding of the other
    # image's different boot footprint. Demand and page identity must agree.
    paired = args.matched.read_text()
    for feature in ('image ', 'SEALED ', 'TEAM cpus '):
        pattern = '^'+feature+r'(\S+)'
        a, = re.findall(pattern,paired,re.M)
        b, = re.findall(pattern,control,re.M)
        if a!=b:
            raise ValueError('foreign paired grant')
    if predictions(paired)!=predictions(control)[:3]:
        raise ValueError('foreign demand for paired grant')
    mib, extra = divmod(number(r'^PHYSICAL ram_bytes (\d+)',paired),1<<20)
    if extra or not 0 < (mib<<20) < ram:
        raise ValueError('unrepresentable paired pressure grant')
prompt = (root/'checks/shared/raw.txt').read_text().strip()
command = [sys.executable, '-B', str(args.launcher if args.launcher is not None else dest/'prism-board-chat.pyz'), '--trace',
           '--ram', str(mib), '--raw', '--tokens', '1', prompt, prompt, 'hi?', '/quit']
log = dest/'pressure.log'
if not args.check_only:
    with log.open('xb') as stderr, log.with_suffix('.out').open('xb') as stdout:
        subprocess.run(command, stderr=stderr, stdout=stdout, check=True)
trace = log.read_text()
if number(r'^PHYSICAL ram_bytes (\d+)', trace) != mib << 20:
    raise ValueError('pressure allocation differs from control prescription')
if re.findall(r'^(?:firmware|image|SURFACE|EQUATIONS|ARITHMETIC|DECODER|RANK|PLATFORM) .+$',trace,re.M) != re.findall(
        r'^(?:firmware|image|SURFACE|EQUATIONS|ARITHMETIC|DECODER|RANK|PLATFORM) .+$',control,re.M):
    raise ValueError('changed provider or weight identity under pressure')
if predictions(trace) != predictions(control)[:3] or len(predictions(trace)) != 3:
    raise ValueError('changed numerical result under pressure')
first, repeat, branch = trace.split('CONTINUATION reused ')[1:]
if (not number(r'^COVER .* overflow (\d+)',first)
        or number(r'resident_pages (\d+)',first) >= resident
        or 'REDUCTION scores 0 ticks 0' not in repeat
        or number(r'^EXTENTS reads (\d+)',repeat)
        or number(r'^EXTENTS reads (\d+)',branch) == 0
        or 'DONE requests 3 state Cold' not in branch):
    raise ValueError('not a complete pressured run')
for request in (first, repeat, branch):
    reads = number(r'^EXTENTS reads (\d+)', request)
    verified = number(r'^EXTENTS reads \d+ verified (\d+)', request)
    validate_schedule(request, reads, verified)
print('Verified fresh, repeated and divergent predictions at',mib,'MiB private RAM')
