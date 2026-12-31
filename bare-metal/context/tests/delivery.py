"""Pass malformed frames directly to the packaged board, bypassing CLI Unicode."""
import ast
import json
import logging
from pathlib import Path
import re
import struct
import subprocess
import sys
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = (ROOT/'checks/shared/raw.txt').read_bytes().rstrip(b'\n')
# A late failure, a truncated final scalar, and an invalid scalar with
# bytes remaining. A length header in the tail must not close the board.
DAMAGED = [SAMPLE + b' \xed\xa0\x80', SAMPLE + b' \xf0\x90\x80',
           b'\xff' + struct.pack('<QQ', 0, 0) + SAMPLE]


def dispatch(package):
    sys.path.insert(0, str(package.resolve()))
    from boot import serve
    logging.basicConfig(level=logging.INFO,format="%(message)s")
    with ZipFile(package) as archive:
        stamp = archive.read('identity').decode().strip()
        firmware = archive.read('firmware'), archive.read('firmware.sha256').decode()
    frames = [(data, 1) for data in [SAMPLE, *DAMAGED, SAMPLE]]
    if serve(package.with_name('prism.img'), stamp, int((ROOT/'checks/ram.mib').read_text()),
             frames, firmware, b'', True, raw_mode=True):
        raise ValueError('published rejected sequence')


def verify(records, trace):
    reference = json.loads((records/'result.json').read_bytes())['candidate']
    firmware, = re.findall(r'^firmware (\w+)$', trace, re.M)
    if firmware != reference['firmware']:
        raise ValueError('incorrect delivery firmware')
    startup, *frames, shutdown = trace.split('READY Ready\n')
    clean = (records/'board.log').read_text()
    for tag in ('PLATFORM', 'DECODER', 'CONTRACT', 'PREFIX'):
        pattern = '^'+tag+' (.+)$'
        observed, = re.findall(pattern,startup,re.M)
        expected, = re.findall(pattern,clean,re.M)
        if observed != expected:
            raise ValueError('unbound admission '+tag)
    release,done = clean.rsplit('READY Ready\n',1)[1].split('DONE requests ')
    if not done.endswith(' state Cold\n'):
        raise ValueError('unsettled control')
    if len(frames) != len(DAMAGED)+2 or shutdown != release+f'DONE requests {len(frames)} state Cold\n':
        raise ValueError('lost frame boundary')
    first, = re.findall(r'^TEXT (.+)$',clean.split('SETTLED 1 ')[0], re.M)
    grant = 'grant' in json.loads((records/'continuation.json').read_text())['witness']
    partition = r'PARTITION live_occupied_peakLive_peakOccupied_peakExtent_grants_visits_refused (\[.*\])\n'
    ownership = r'OWNERSHIP heap_pages_returned (\d+) capacity_before (\d+) capacity_after (\d+)\n'
    if grant:
        initial, = re.findall(partition+ownership, frames[0])
        prior = json.loads(initial[0])
        capacity = int(initial[-1])
    for ordinal, frame in enumerate(frames, 1):
        settled = f'SETTLED {ordinal} Ready\n'
        if not frame.endswith(settled):
            raise ValueError('unsettled frame')
        if ordinal not in (1, len(frames)):
            team = f"TEAM joined 1 worker_batches 0 available {reference['cpus']}\n"
            if grant:
                cleanup = re.match(partition+ownership, frame)
                if cleanup is None:
                    raise ValueError('unconfirmed workspace return')
                current = json.loads(cleanup[1])
                released, before, after = map(int, cleanup.groups()[1:])
                if (len(current) != len(prior) or current[:2] != prior[:2] or current[-1]
                        or any(x < y for x, y in zip(current[2:-1], prior[2:-1], strict=True))
                        or after != capacity or before+released != after):
                    raise ValueError('retained malformed input or changed working interval')
                frame = frame[cleanup.end():]
                prior = current
            if frame != team+'REFUSAL CancelActive\nREJECT utf8\n' + settled:
                raise ValueError('malformed input changed active state')
            continue
        digest, = re.findall(r'^prediction 1 token \d+ scores (\d+) (blake3:\w+) bytes ', frame, re.M)
        if digest != (str(reference['scoresPerReadout']), reference['scoreDigests'][0]):
            raise ValueError('different readout')
        text, = re.findall(r'^TEXT (.+)$', frame, re.M)
        if text != first:
            raise ValueError('different published bytes')
        extent, = re.findall(r'^CONTINUATION reused (\d+) added (\d+)$', frame, re.M)
        if ordinal == 1:
            reused, size = extent
            if reused != '0' or not int(size):
                raise ValueError('unverified initial demand')
        else:
            if extent != (size,'0') or 'frontier ' in frame:
                raise ValueError('reevaluated prefix after rejection')
            for tag in ('STREAM','SCHEDULE','SHARING'):
                line, = re.findall('^'+tag+' (.+)$',frame,re.M)
                counters = line.split()
                if not counters or len(counters)%2 or any(map(int,counters[1::2])):
                    raise ValueError('unexpected replay work '+tag)


def challenge(records):
    trace = (records/'delivery.log').read_text()
    verify(records,trace)
    if 'grant' in json.loads((records/'continuation.json').read_text())['witness']:
        prefix, rest = trace.split('SETTLED 1 Ready\n')
        frame, remaining = rest.split('SETTLED 2 Ready\n')
        first, = re.findall(r'^PARTITION \S+ (\[.*\])$', frame, re.M)
        for i in (0, 1, -1):
            changed = json.loads(first)
            changed[i] += 1
            try:
                verify(records,prefix+'SETTLED 1 Ready\n'+frame.replace(first,json.dumps(changed))+'SETTLED 2 Ready\n'+remaining)
            except ValueError:
                continue
            raise ValueError('unnoticed malformed frame heap mutation')
    for old,new in [
        ('REFUSAL CancelActive','REFUSAL Reject'),
        ('REJECT utf8','TEXT []'),
        ('REJECT utf8','frontier 0..1'),
        ('STREAM blocks 0 ticks 0','STREAM blocks 1 ticks 0'),
        ('added 0','added 1'),
        ('DONE requests','RESET'),
    ]:
        if old not in trace:
            raise ValueError('missing challenge subject '+old)
        try:
            verify(records,trace.replace(old,new,1))
        except ValueError:
            continue
        raise ValueError('accepted altered frame evidence '+new)


if __name__ == '__main__':
    if sys.argv[1] == '--guest':
        dispatch(Path(sys.argv[2]))
    else:
        folder = Path(sys.argv[1])
        log = folder/'delivery.log'
        if len(sys.argv) > 2:
            observed = subprocess.run([sys.executable, '-B', __file__, '--guest', sys.argv[2]],
                                      check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            trace = re.sub(r'^qemu-system-.*\n', '', observed.stderr.decode(), flags=re.M)
            verify(folder, trace)
            payload = b''.join(bytes(ast.literal_eval(line))+b'\n' for line in
                               re.findall(r'^TEXT (.+)$', trace, re.M))
            if observed.stdout != payload:
                raise ValueError('transport differs from published text')
            with log.open('x') as out:
                out.write(trace)
        challenge(folder)
        print('Rejected malformed frames and reused the preceding causal state without evaluation')
