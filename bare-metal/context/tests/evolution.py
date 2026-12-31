"""Replay logical state demand independently of the recurrence lowering."""
import json
from pathlib import Path
import re
import struct
import sys


def counts(text, pattern):
    row, = re.findall('^' + pattern + '$', text, re.M)
    return tuple(map(int, row))


def contractions(law):
    """Count distinct ordered reductions, cutting the observed and restored paths."""
    prior, key, _, log, _, _, _ = (name for name, _ in law['ports'])
    nodes = {name: (op, args) for name, op, *args in law['nodes']}
    gate = law['retain']['gate']
    if nodes[gate] != ('exponential', [log]):
        raise ValueError('no sign evidence for initial product')
    zero = {prior}
    for name, (op, args) in nodes.items():
        if op == 'mul' and gate in args and any(v in zero for v in args):
            zero.add(name)

    def closure(root, cut):
        visited = set()
        pending = [root]
        while pending:
            x = pending.pop()
            if x in visited or x in cut or x not in nodes:
                continue
            visited.add(x)
            pending.extend(nodes[x][1])
        return {v for v in visited if nodes[v][0] == 'exact'}

    state = closure(law['successor'], set())
    extra = closure(law['observe'], {law['successor']}) - state
    saved = closure(law['successor'], {prior, *law['retain'].values()})
    if saved:
        raise ValueError('replay requires an unrecorded contraction')
    avoided = {v for v in state if nodes[v][1][0] in zero and nodes[v][1][1] == key}
    return len(state), len(avoided), len(extra)


def demand(trace, params, law):
    stages = params['layers'] - params['predictions']
    layers = params['recurrent'][:stages]
    width, heads, groups = (params[k] for k in ('d', 'heads', 'groups'))
    if (len(layers) != stages or heads * width != params['inner']
            or groups <= 0 or law['scalar'] != 'binary32'
            or law['initial'] != 'positiveZero' or law['settle'] != 'allRows'):
        raise ValueError('unaccounted evolution geometry')
    prompt, = re.findall(r'^CONTINUATION reused 0 added (\d+)$', trace, re.M)
    events = re.findall(r'^frontier (\d+)\.\.(\d+) stages (\d+) ', trace, re.M)
    if not events or len(events) != len(re.findall(r'^prediction ', trace, re.M)):
        raise ValueError('missing observation')
    end = 0
    for i, event in enumerate(events):
        start, stop, size = map(int, event)
        if start != end or stop <= start or size != stages or stop != int(prompt) + i:
            raise ValueError('noncausal frontier')
        end = stop
    frames = end * sum(layers)
    rows = frames * heads * width
    initial = sum(layers) * heads * width
    observed = rows - (end - len(events)) * heads * width * layers[-1]
    delta = counts(trace, r'DELTA frames (\d+) heads (\d+) initial_rows (\d+) ticks (\d+)')
    saved = counts(trace, r'CORRECTIONS captured_rows (\d+) restored_rows (\d+) replay_ticks (\d+)')
    if delta[:3] != (frames, heads, initial) or saved != (rows, 0, 0):
        raise ValueError(('unexplained recurrence', delta, saved))
    if frames and not delta[3]:
        raise ValueError('missing recurrence timing')
    if 'WORK rms_hyper_delta' in trace:
        work = counts(trace, r'WORK rms_hyper_delta \[(\d+), (\d+), (\d+)\] .*')
        if work[-1] != frames * heads:
            raise ValueError('head count disagrees with work')
    live, skipped, extra = contractions(law)
    return dict(frames=frames, headUpdates=frames*heads, initialRows=initial,
                capturedRows=rows, observedRows=observed,
                exactProductTerms=(rows*live-initial*skipped+observed*extra)*width,
                recordedKeyBytes=frames*groups*width*struct.calcsize('<f'))


def branch_demand(trace, params):
    # The independent continuity test checks the requested branch identities.
    # Derive the physical row obligations directly from their causal lengths.
    per_position = sum(params['recurrent'][:params['layers']-params['predictions']])
    rows = per_position * params['inner']
    total = 0
    for request in re.split(r'(?=^CONTINUATION reused )', trace, flags=re.M)[1:]:
        reused, new = counts(request, r'CONTINUATION reused (\d+) added (\d+)')
        matched, restored = counts(request, r'DEPENDENCIES matched (\d+) reconstructed (\d+) .*')
        captured, rebuilt, cost = counts(request, r'CORRECTIONS captured_rows (\d+) restored_rows (\d+) replay_ticks (\d+)')
        frames, heads, initial, ticks = counts(request, r'DELTA frames (\d+) heads (\d+) initial_rows (\d+) ticks (\d+)')
        if (matched != reused or restored > reused or captured != new * rows
                or rebuilt != restored * rows or bool(rebuilt) != bool(cost)
                or frames != (new + restored) * per_position or heads != params['heads']
                or initial != (rows if new and not reused else 0) or bool(ticks) != bool(frames)):
            raise ValueError('unaccounted branch work')
        total += rebuilt
    if rows and not total:
        raise ValueError('missing restoration trial')
    return total


def verify(folder, decoder):
    law = json.loads(decoder.read_bytes())['admission']['prismModel']['facets']['desiredState']['execution']['evolution']
    params = json.loads((Path(__file__).resolve().parents[1]/'.local/operands.json').read_bytes())['parameters']
    values = []
    for name in ('host','control','cpu-reverse/host','cpu-reverse/control','stream/candidate',
                 'stream/previous','stream-reverse/candidate','stream-reverse/previous'):
        trace = (folder/(name+'.log')).read_text()
        values.append(demand(trace, params, law))
    if not all(v == values[0] for v in values):
        raise ValueError('inconsistent state demand')
    branches = (folder/'board.log').read_text()
    total = branch_demand(branches, params)
    # A consistent account requires independent geometry even if two
    # counters were increased together in every provider trace.
    for check, text, fields in ((lambda t: demand(t, params, law), trace,
                                 ('frames', 'heads', 'initial_rows', 'captured_rows')),
                                (lambda t: branch_demand(t, params), branches,
                                 ('reconstructed', 'restored_rows', 'captured_rows'))):
        for field in fields:
            changed = re.sub(r'\b' + field + r' (\d+)', lambda m: field+' '+str(int(m[1])+1), text, count=1)
            try:
                check(changed)
            except ValueError:
                continue
            raise ValueError('accepted altered ' + field)
    print('Reconciled restored rows', total)
    print('Derived recurrent demand', values[0])


if __name__ == '__main__':
    verify(Path(sys.argv[1]), Path(sys.argv[2]))
