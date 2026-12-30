"""Replay the indexed compiler qualification from public fixture traces."""
from contextlib import redirect_stdout
from pathlib import Path
import json
import re
import subprocess
import sys

import continuation
import continuity

base = Path(__file__).resolve().parents[1]
data = Path(sys.argv[1])


def read(tag):
    return (data / (tag+'.log')).read_text()


def one(pattern, text):
    hit, = re.findall('^'+pattern, text, re.M)
    return hit


def require(condition, message):
    if not condition:
        raise ValueError(message)


with redirect_stdout(sys.stderr):
    continuity.validate(read('board'))
    subprocess.run([sys.executable, '-B', base/'tests/pressure.py', data, '--check-only'],
                   stdout=sys.stderr, check=True)
    require(continuation.inspect(data,'candidate') == continuation.inspect(data,'previous'),
            'continuation changed')
pins = json.loads((base/'checks/provider.json').read_text())
identity = one(r'firmware (\w+)',read('board'))
for tag in ('board','pressure','candidate','save','resume','corrupt'):
    trace = read(tag)
    require(one(r'firmware (\w+)',trace)==identity, 'firmware mismatch')
    for label in ('platform','decoder'):
        require(one(label.upper()+r' (\S+)',trace)==pins[label], 'unbound '+label)
require('FAIL ' in read('corrupt') and 'context identity mismatch' in read('corrupt')
        and 'READY Ready' not in read('corrupt'), 'damaged state accepted')
saved = int(one(r'PREFIX (\d+) positions',read('save')))
require(saved == int(one(r'RESUMED (\d+) positions',read('resume'))) > 0, 'restore failed')
require('DONE requests 0 state Cold' in read('resume'), 'unclean resume')


def metrics(trace):
    private, shared = map(int,one(r'PHYSICAL ram_bytes (\d+) rom_bytes (\d+)',trace))
    hz = int(one(r'ADMITTED \w+ ticks_per_second (\d+)',trace))
    total, io, verify = map(int,one(r'TIME ticks (\d+) io (\d+) verify (\d+)',trace))
    first = float(one(r'first_seconds (\S+)',trace))
    more = [float(t) for t in re.findall(r'^next_seconds (\S+)',trace,re.M)]
    digests = re.findall(r'^prediction \d+ token \d+ scores (\d+) (blake3:\w+)',trace,re.M)
    count = int(one(r'Prism .* vocab (\d+)',trace))
    require(len(digests)==1+len(more) and all(int(n)==count for n,_ in digests),'incomplete readout')
    return dict(firmware=one(r'firmware (\w+)',trace),privateBytes=private,sharedBytes=shared,
                cpus=int(one(r'TEAM cpus (\d+)',trace)),
                prepareSeconds=float(one(r'SEALED .* prepare_seconds (\S+)',trace)),
                bootSeconds=float(one(r'boot_seconds (\S+)',trace)),
                firstSeconds=first,followingSeconds=more,scoresPerReadout=count,
                scoreDigests=[d for _,d in digests],
                guestTicksPerSecond=hz,requestTicks=total,ioTicks=io,verifyTicks=verify,
                streamedBlocks=int(one(r'STREAM blocks (\d+)',trace)),
                streamTicks=int(one(r'STREAM .* ticks (\d+)',trace)),
                readBytes=int(one(r'EXTENTS .* direct_bytes (\d+)',trace)),
                mappedBytes=int(one(r'SOURCE mapped_bytes (\d+)',trace)))


previous, current = [metrics(read(tag)) for tag in ('previous','candidate')]
for key in ('privateBytes','sharedBytes','cpus','scoresPerReadout','scoreDigests','guestTicksPerSecond'):
    require(previous[key]==current[key],'different provider or result')
runs = {}
for tag in ('board','pressure'):
    trace = read(tag)
    runs[tag] = dict(privateBytes=int(one(r'PHYSICAL ram_bytes (\d+)',trace)),
                     readOnlyBytes=int(one(r'PHYSICAL .* rom_bytes (\d+)',trace)),
                     requests=[dict(reused=int(a),added=int(b),seconds=float(t))
                     for a,b,t in re.findall(r'^CONTINUATION reused (\d+) added (\d+).*?^first_seconds (\S+)',trace,re.M|re.S)])
print(json.dumps(dict(platform=pins['platform'],decoder=pins['decoder'],
                      checkpointPositions=saved,previous=previous,candidate=current,**runs),indent=2))
