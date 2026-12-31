"""Derive causal observation and operand demand from decoder frontiers.

Counts describe logical elements and payload bytes, not allocator traffic,
disk I/O or a peak. Only fresh, one-frontier-per-observation traces apply.
"""
import json
from pathlib import Path
import re
import struct
import sys


def demand(trace, params, contract):
    stages = params['layers'] - params['predictions']
    layers = [i for i in range(stages) if not params['recurrent'][i]]
    spec = params['attention']
    projection = contract['reduce']['projection']
    if sorted(projection) != ['gate', 'query'] or contract['reduce']['codec'] != 'binary16.rne':
        raise ValueError('unknown projection payload')
    incoming, = re.findall(r'^CONTINUATION reused 0 added (\d+)$', trace, re.M)
    events = re.findall(r'^frontier (\d+)\.\.(\d+) stages (\d+) ', trace, re.M)
    if not events or len(events) != len(re.findall(r'^prediction ', trace, re.M)):
        raise ValueError('observation mismatch')
    end = commits = queries = visits = ranks = 0
    for ordinal, frame in enumerate(events):
        start, stop, size = map(int, frame)
        if (start != end or size != stages or stop <= start
                or stop != int(incoming) + ordinal):
            raise ValueError('noncausal trial')
        end = stop
        for layer in layers:
            commits += stop - start
            group = params['compression'][layer]
            first = stop - 1 if layer + 1 == stages else start
            queries += stop - first
            for pos in range(first, stop):
                completed, tail = divmod(pos + 1, group) if group else (0, pos + 1)
                keep = spec['top'] // group if group else 0
                if completed > keep:
                    ranks += completed
                visits += min(completed, keep) * group + tail
    lanes = spec['heads'] * spec['d']
    return dict(commits=commits, queries=queries, historyRows=visits,
                headUpdates=visits * spec['heads'], products=visits * lanes,
                indexProducts=ranks * spec['idxHeads'] * spec['idx'],
                directHalfBytes=commits * 2 * spec['groups'] * spec['d'] * struct.calcsize('<e'),
                borrowedBytes=queries * len(projection) * lanes * struct.calcsize('<f'))


def verify(folder, decoder):
    contract = json.loads(decoder.read_bytes())['admission']['prismModel']['facets']['desiredState']['execution']['streams']
    params = json.loads((Path(__file__).resolve().parents[1]/'.local/operands.json').read_bytes())['parameters']
    evidence = (folder/'rows.log').read_text().splitlines()
    if not evidence.count('VERIFIED') or evidence.count('VERIFIED') != evidence.count(
            'Verified grouped streams, binary16 ties, ordered score and readout bits'):
        raise ValueError('missing stream differential')
    observed = (folder/'observed.log').read_text()
    scans = re.findall(r'^Deferred (\d+) positions, zero history reads before observation, matched three full rankings, '
                       r'all FP16 words and ordered observations, resident index (true|false)$', observed, re.M)
    if (not observed.startswith('Verified correlation mean with a single carry and reversed projection layout\n')
            or len(scans) != 2 or len({size for size,_ in scans}) != 1
            or min(int(size) for size,_ in scans) <= params['attention']['top']
            or {mode for _,mode in scans} != {'true','false'}):
        raise ValueError('missing sparse stream or second relation evidence')
    allocations = re.findall(r'^Selected scan requested (\d+) allocation of (\d+) bytes for (\d+) outputs$', observed, re.M)
    width = params['attention']['heads'] * params['attention']['d']
    required = (1, width * struct.calcsize('<f'), width)
    if len(allocations) != len(scans) * 3 or {tuple(map(int,a)) for a in allocations} != {required}:
        raise ValueError('unexplained stream workspace')
    values = []
    for name in ('host','control','cpu-reverse/host','cpu-reverse/control','stream/candidate',
                 'stream/previous','stream-reverse/candidate','stream-reverse/previous'):
        trace = (folder/(name+'.log')).read_text()
        values.append(demand(trace, params, contract))
    if not all(value == values[0] for value in values):
        raise ValueError('different stream demand')
    print('Derived ordered stream demand', values[0])
    # Measure the whole guest separately from the isolated allocation test.
    # Index placement and request history can change the number of grants.
    def heap(run):
        trace = (run.with_suffix('.log')).read_text()
        row, = re.findall(r'^PARTITION live_occupied_peakLive_peakOccupied_peakExtent_grants_visits_refused (\[.+\])$', trace, re.M)
        _, _, peak, occupied, span, grants, visits, failures = json.loads(row)
        if failures or not 0 < peak <= occupied <= span or grants <= 0:
            raise ValueError('unsettled streaming allocation')
        return dict(grants=grants, visits=visits, peakLive=peak, peakOccupied=occupied, extent=span)
    for order in ('stream', 'stream-reverse'):
        control = heap(folder/order/'previous')
        candidate = heap(folder/order/'candidate')
        print(order, 'guest allocation changes', {k: candidate[k] - v for k,v in control.items()})


if __name__ == '__main__':
    verify(Path(sys.argv[1]),Path(sys.argv[2]))
