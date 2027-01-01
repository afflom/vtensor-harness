"""Replay the indexed compiler qualification from public fixture traces."""
from contextlib import redirect_stdout
from pathlib import Path
import json
import math
import re
import subprocess
import sys

import continuation
import continuity

base = Path(__file__).resolve().parents[1]
data = Path(sys.argv[1])
archive = data if sys.argv[2:] == ['--archive'] else None
if archive and archive.resolve().parent != base/'checks':
    raise ValueError('archives require independently tracked release pins')


def read(tag):
    return (data / (tag+'.log')).read_text()


def one(pattern, text):
    hit, = re.findall('^'+pattern, text, re.M)
    return hit


def require(condition, message):
    if not condition:
        raise ValueError(message)


with redirect_stdout(sys.stderr):
    continuity.validate(read('board'), archive=archive)
    subprocess.run([sys.executable, '-B', base/'tests/pressure.py', data, '--check-only'],
                   stdout=sys.stderr, check=True)
    reference = continuation.inspect(data,'previous')
    for folder in (data,data/'reverse'):
        for tag in ('candidate','previous'):
            require(continuation.inspect(folder,tag)==reference,'continuation changed')
pins = json.loads(((archive or base/'checks')/'provider.json').read_text())
identity = one(r'firmware (\w+)',read('board'))
for tag in ('board','pressure','candidate','save','resume','corrupt','reverse/candidate'):
    trace = read(tag)
    require(one(r'firmware (\w+)',trace)==identity, 'firmware mismatch')
    for label in ('platform','decoder'):
        require(one(label.upper()+r' (\S+)',trace)==pins[label], 'unbound '+label)
require('FAIL ' in read('corrupt') and 'context identity mismatch' in read('corrupt')
        and 'READY Ready' not in read('corrupt'), 'damaged state accepted')
saved = int(one(r'PREFIX (\d+) positions',read('save')))
require(saved == int(one(r'RESUMED (\d+) positions',read('resume'))) > 0, 'restore failed')
require('DONE requests 0 state Cold' in read('resume'), 'unclean resume')
require(one(r'CONTRACT (\w+)',read('save'))==one(r'CONTRACT (\w+)',read('resume')), 'changed state contract')
sent = int(one(r'HISTORY reads \d+ writes \d+ received \d+ sent (\d+)',read('save')))
received = int(one(r'HISTORY reads \d+ writes 0 received (\d+) sent 0',read('resume')))
if 'PRODUCER ' in read('resume'):
    require(one(r'PRODUCER (\w+)',read('resume')) == one(r'SURFACE (\w+)',read('save')), 'unknown origin')
    require(0 < received < sent, 'unexpected full history read')
    fault=read('deferred')
    require(one(r'firmware (\w+)',fault)==identity and
            one(r'DECODER (\S+)',fault)==pins['decoder'] and
            one(r'CONTRACT (\w+)',fault)==one(r'CONTRACT (\w+)',read('save')) and
            re.search(r'^READY Ready\n.*?^TURN .*?^FAIL .*context identity mismatch',fault,re.M|re.S)
            and not re.search(r'^(prediction |CHECKPOINT )',fault,re.M),'invalid lazy integrity check')
    overlap=json.loads((data/'coexist.json').read_text())
    require(overlap == dict(firmware=identity,decoder=pins['decoder'],
            contract=one(r'CONTRACT (\w+)',read('save')),position=saved,
            physical=one(r'PHYSICAL (.+)',read('save')),checkpoint=one(r'CHECKPOINT (.+)',read('save')),
            overlap=True,duplicateRefused=True),'independent session settlement mismatch')
else:
    require(archive and received == sent, 'checkpoint byte mismatch')


# The earlier wire format recorded only installations as readBytes.
# Preserve that exact field for archived receipts. New evidence always
# records both disjoint destinations and their sum.
legacy = archive and 'installedBytes' not in json.loads((archive/'result.json').read_bytes())['candidate']

def transfers(trace):
    installed, temporary = map(int,one(r'EXTENTS .* direct_bytes (\d+) transient_bytes (\d+)',trace))
    if legacy:
        return dict(readBytes=installed)
    return dict(installedBytes=installed,transientBytes=temporary,readBytes=installed+temporary)


def metrics(trace):
    private, shared = map(int,one(r'PHYSICAL ram_bytes (\d+) rom_bytes (\d+)',trace))
    require(one(r'PREFIX (\d+) positions', trace)=='0', 'nonempty initial prefix')
    require(one(r'CONTINUATION reused (\d+) added', trace)=='0', 'unexpected replay')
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
                **transfers(trace),
                mappedBytes=int(one(r'SOURCE mapped_bytes (\d+)',trace)))


previous, current = [metrics(read(tag)) for tag in ('previous','candidate')]
require(previous['firmware']!=current['firmware'], 'no independent comparison')
for key in ('privateBytes','sharedBytes','cpus','scoresPerReadout','scoreDigests','guestTicksPerSecond'):
    require(previous[key]==current[key],'different provider or result')
reverse = {tag:metrics(read('reverse/'+tag)) for tag in ('previous','candidate')}
for tag, report in reverse.items():
    forward = current if tag=='candidate' else previous
    for key in ('firmware','privateBytes','sharedBytes','cpus','guestTicksPerSecond','scoresPerReadout',
                'scoreDigests','streamedBlocks'):
        require(report[key]==forward[key],'changed execution contract')
runs = {}
for tag in ('board','pressure'):
    trace = read(tag)
    runs[tag] = dict(privateBytes=int(one(r'PHYSICAL ram_bytes (\d+)',trace)),
                     readOnlyBytes=int(one(r'PHYSICAL .* rom_bytes (\d+)',trace)),
                     requests=[dict(reused=int(a),added=int(b),seconds=float(t))
                     for a,b,t in re.findall(r'^CONTINUATION reused (\d+) added (\d+).*?^first_seconds (\S+)',trace,re.M|re.S)])

def progression(trace, output, count):
    """Validate a raw, untruncated measurement against its own causal events."""
    prompt = int(one(r'CONTINUATION reused 0 added (\d+)', trace))
    require(prompt>0 and one(r'END (\S+)',trace)=='length','incomplete measured interval')
    position = emitted = 0
    text = bytearray()
    for event in re.finditer(r'^frontier (\d+)\.\.(\d+) |^prediction (\d+) .* bytes (\[.*\])$',trace,re.M):
        start, end, ordinal, payload = event.groups()
        if start is not None:
            require(int(start)==position<int(end),'discontinuous frontier')
            position = int(end)
        else:
            require(position==prompt+emitted and int(ordinal)==emitted+1,'misordered prediction')
            text.extend(json.loads(payload))
            emitted += 1
    require(emitted==count and position==prompt+count-1 and output==text+b'\n','incomplete delivery')


result = dict(platform=pins['platform'],decoder=pins['decoder'],
              checkpointPositions=saved,previous=previous,candidate=current,reverse=reverse,**runs)
primary = ['stream', 'stream-reverse']
orders = primary.copy()
replicas = data/'replicas'
if replicas.exists():
    require(all((data/order).is_dir() for order in orders), 'replication without a complete control pair')
    for pair in sorted(replicas.iterdir()):
        require(pair.is_dir() and {p.name for p in pair.iterdir()} == set(primary),
                'incomplete replicated launch orders')
        orders_for_pair = [str((pair/name).relative_to(data)) for name in primary]
        require(all((data/path).is_dir() for path in orders_for_pair), 'missing replicated pair')
        orders.extend(orders_for_pair)
for order in orders:
    if not (data/order).exists():
        continue
    extended = {}
    for tag in ('previous','candidate'):
        trace = read(order+'/'+tag)
        scores = continuation.inspect(data/order,tag)
        short = result[tag]
        report = metrics(trace)
        for key in ('firmware','privateBytes','sharedBytes','cpus','guestTicksPerSecond','scoresPerReadout'):
            require(report[key]==short[key],'incomparable long trial')
        for key in ('DECODER','PLATFORM','CONTRACT','ATTACH'):
            require(one(key+r' (.+)',trace)==one(key+r' (.+)',read(tag)), 'different '+key)
        progression(trace, scores[3], len(report['scoreDigests']))
        n = len(reference[2])
        require(scores[:2]==reference[:2] and len(scores[2])>n and scores[2][:n]==reference[2],
                'longer generation did not continue the same numerical trajectory')
        if tag=='previous':
            control = scores
        else:
            require(scores==control, 'different long continuation')
        formats = {}
        for codec,rows,blocks,ticks in re.findall(r'^FORMAT (\d+) rows (\d+) blocks (\d+) ticks (\d+)$',trace,re.M):
            require(codec not in formats, 'duplicate format')
            formats[codec] = dict(rows=int(rows),blocks=int(blocks),ticks=int(ticks))
        for metric,field in [('blocks','streamedBlocks'),('ticks','streamTicks')]:
            require(sum(x[metric] for x in formats.values())==report[field],'unreconciled stream '+metric)
        intervals = report['followingSeconds']
        require(all(math.isfinite(t) and t>0 for t in [report['firstSeconds'],*intervals]),'invalid generation clock')
        report.update(formats=formats,followingPerSecond=len(intervals)/sum(intervals))
        extended[tag]=report
    if order!='stream':
        for tag,report in extended.items():
            for key in ('firmware','scoresPerReadout','scoreDigests','streamedBlocks'):
                require(report[key]==result['stream'][tag][key],'reverse changed '+key)
            require((data/order/(tag+'.out')).read_bytes()==(data/'stream'/(tag+'.out')).read_bytes(),
                    'different emitted bytes between launch orders')
    result[order]=extended
print(json.dumps(result,indent=2))
