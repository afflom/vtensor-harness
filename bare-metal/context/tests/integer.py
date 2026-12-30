"""Independent reconstruction of demanded integer work from real provider receipts."""
from pathlib import Path
import json
import math
import re
import sys

root = Path(__file__).resolve().parents[1]


def model(path):
    return json.loads(path.read_bytes())['admission']['prismModel']['facets']['desiredState']['execution']


def shape(record, axis):
    sizes = set()

    def visit(fields):
        for item in fields:
            if len(item) == 3:
                name, count, children = item
                if name == axis:
                    sizes.add(count)
                visit(children)

    visit(record['fields'])
    size, = sizes
    return size


def domains(decoder):
    projection = model(root/'system/console.json')['projection']
    records = decoder['representations']
    result = {}
    for wire, key in projection['binding'].items():
        tag = projection['domain']['wire'][wire]
        if key in records['grids']:
            rec = records['grids'][key]
            result[tag] = (shape(rec, rec['group']), shape(rec, rec['vector'])*rec['dimension'])
        elif key == 'Symmetric':
            rec = records['vectors'][key]
            result[tag] = (None, math.prod(shape(rec, axis) for axis in rec['order']))
    return result


def observed(pattern, trace):
    event, = re.findall('^'+pattern+'$', trace, re.M)
    return tuple(map(int, event))


def work(trace, geometry):
    # Each frontier may share a coefficient across distinct inputs.
    # These fixtures have no duplicate expert per position. When a
    # frontier is wider than two, derive an interval, not a guessed fanout.
    width = max((int(b)-int(a) for a,b in re.findall(
        r'^frontier (\d+)\.\.(\d+) stages ', trace, re.M)), default=0)
    direct, shared = observed(r'GRID direct_groups (\d+) shared_groups (\d+)', trace)
    blocks, elapsed = observed(r'STREAM blocks (\d+) ticks (\d+)', trace)
    formats = re.findall(r'^FORMAT (\d+) rows (\d+) blocks (\d+) ticks (\d+)$', trace, re.M)
    if len({tag for tag,*_ in formats}) != len(formats):
        raise ValueError('duplicate wire receipt')
    remaining = [blocks, elapsed]
    requests = products = ticks = 0
    for row in formats:
        tag, rows, n, duration = map(int, row)
        if not 0 < rows <= n:
            raise ValueError('impossible row demand')
        remaining[0] -= n
        remaining[1] -= duration
        if tag in geometry:
            groups, lanes = geometry[tag]
            if groups is not None:
                requests += n*groups
            products += n*(groups if groups is not None else 1)*lanes
            ticks += duration
    if any(remaining):
        raise ValueError('unaccounted row work')
    if not direct + 2*shared <= requests <= direct + width*shared:
        raise ValueError('invalid grid acquisition count')
    return products, requests, direct, shared, ticks


def check(folder, decoder):
    geometry = domains(decoder)

    def run(path):
        trace = (folder/(path+'.log')).read_text()
        parts = re.split('^CONTINUATION reused ', trace, flags=re.M)[1:]
        if not parts or len(parts) != len(re.findall('^GRID ', trace, re.M)):
            raise ValueError('missing requests')
        return [work(p, geometry)[:-1] for p in parts]

    pressure = run('pressure')
    if run('board')[:len(pressure)] != pressure or run('candidate') != run('reverse/candidate'):
        raise ValueError('different integer demand')
    if run('stream/candidate') != run('stream/previous'):
        raise ValueError('changed logical demand in paired trial')
    trace = (folder/'stream/candidate.log').read_text()
    products, requests, direct, shared, ticks = work(trace, geometry)
    for trial in [folder, folder/'cpu-reverse']:
        for tag in ['host', 'control']:
            cpu = (trial/(tag+'.log')).read_text()
            if observed(r'GRID direct_groups (\d+) shared_groups (\d+)', cpu) != (direct,shared):
                raise ValueError('different host acquisition count')
    for label in ('direct_groups', 'shared_groups', 'STREAM blocks', r'FORMAT \d+ rows \d+ blocks'):
        changed = re.sub(r'\b('+label+r' )([0-9]+)', lambda m:m[1]+str(int(m[2])+1), trace, count=1)
        try:
            work(changed, geometry)
        except ValueError:
            continue
        raise AssertionError('accepted modified '+label)
    print('Generated integer work:', products, 'logical byte products,', requests, 'grid group demands,',
          requests-direct-shared, 'repeat group preparations avoided,', ticks, 'inclusive row ticks')


if __name__ == '__main__':
    check(Path(sys.argv[1]), model(Path(sys.argv[2])))
