"""Reconstruct selected demand and validate release receipts on the real comparison fixtures."""
from pathlib import Path
import json
import re
import struct
import sys

ROOT = Path(__file__).resolve().parents[1]
EVENT = (r'^ORDERED terms (\d+) held (\d+) carries (\d+) peak_rows (\d+) '
         r'full_rows (\d+) row_bytes (\d+)$')


def verify(trace, parameters):
    slot = parameters['slot']
    stages = parameters['layers'] - parameters['predictions']
    width = parameters['h'] * struct.calcsize('<f')
    inputs = re.split('^CONTINUATION reused ', trace, flags=re.M)[1:]
    if not inputs or len(re.findall(r'^ORDERED ', trace, re.M)) != len(inputs):
        raise ValueError('unbound release receipt')
    results = []
    for part in inputs:
        fields, = re.findall(EVENT, part, re.M)
        terms, held, carries, peak, full, size = map(int, fields)
        frames = [tuple(map(int, f)) for f in re.findall(
            r'^frontier (\d+)\.\.(\d+) stages (\d+) ', part, re.M)]
        omitted, = re.findall(r'^BASIS .* omitted_mlp_positions (\d+)$', part, re.M)
        hits, = re.findall(r'^PRODUCTS reused \d+ mixtures (\d+) ', part, re.M)
        if any(s != stages or a >= b for a,b,s in frames):
            raise ValueError('invalid consumer geometry')
        # These public fixtures use distinct admitted input classes per
        # frontier. Omission and reuse eliminate entire mixture consumers.
        consumers = sum((b-a)*s for a,b,s in frames) - int(omitted) - int(hits)
        if carries != consumers or terms != consumers*slot or size != width:
            raise ValueError('inconsistent contribution demand')
        if (held > terms-carries or not peak <= full <= terms or full % slot
                or full > slot*max((b-a for a,b,_ in frames), default=0)
                or peak < full//slot or bool(peak) != bool(terms)):
            raise ValueError('invalid contribution lifetime')
        results.append(tuple(map(int, fields)))
    return results


def check(folder):
    parameters = json.loads((ROOT/'.local/operands.json').read_bytes())['parameters']
    def run(name):
        return verify((folder/(name+'.log')).read_text(), parameters)
    board = run('board')
    pressure = run('pressure')
    if pressure != board[:len(pressure)]:
        raise ValueError('pressure changed release order')
    if run('candidate') != run('reverse/candidate'):
        raise ValueError('trial order changed release evidence')
    guest, = run('stream/candidate')
    host, = re.findall(EVENT, (folder/'host.log').read_text(), re.M)
    if guest != tuple(map(int, host)):
        raise ValueError('inconsistent CPU release receipts')
    first = (folder/'board.log').read_text()
    for field in ('terms','held','carries','peak_rows','full_rows','row_bytes'):
        changed = re.sub(r'(?m)^(ORDERED .*?\b'+field+r' )\d+',
                         lambda m:m[1]+str(guest[0]+guest[-1]+1), first, count=1)
        try:
            verify(changed, parameters)
        except ValueError:
            continue
        raise AssertionError('accepted altered '+field)
    terms, held, carries, peak, full, size = guest
    print('Released',terms-carries,'of',terms,'routed terms before terminal projection,',
          held,'waited for rank, peak',peak*size,'bytes of',full*size)


if __name__ == '__main__':
    check(Path(sys.argv[1]))
