"""Derive logical scan multiplicity from fresh frontiers, independent of instruction timing."""
from pathlib import Path
import json
import re
import struct
import sys


def count(trace, parameters, scan):
    stages = parameters['layers'] - parameters['predictions']
    active = [i for i in range(stages) if not parameters['recurrent'][i]]
    attention = parameters['attention']
    terms = scan['functions']
    plane = len(terms[scan['scan']['update']]['result'])
    features = len(terms[scan['scan']['observe']]['result'])
    width, rem = divmod(attention['rotary'], plane)
    if rem or not width or not active:
        raise ValueError('unbound plane geometry')
    frames = [tuple(map(int, m)) for m in re.findall(
        r'^frontier (\d+)\.\.(\d+) stages (\d+) ', trace, re.M)]
    predicted = len(re.findall(r'^prediction ', trace, re.M))
    initial, = re.findall(r'^CONTINUATION reused 0 added (\d+)$', trace, re.M)
    if predicted != len(frames) or not predicted or frames[0][1] != int(initial):
        raise ValueError('expected one observed frontier per prediction in this fixture')
    end = uses = anchors = max_live = 0
    for first, stop, size in frames:
        if size != stages or first != end or first >= stop:
            raise ValueError('broken causal frontier')
        end = stop
        max_live = max(max_live, stop - first)
        for layer in active:
            group = parameters['compression'][layer]
            for pos in range(first, stop):
                # Every position has a key. The terminal layer observes
                # only the final query of a prediction frontier.
                observed = layer != stages - 1 or pos + 1 == stop
                uses += 1 + observed
                if group:
                    pooled, tail = divmod(pos + 1, group)
                    if tail == 0:
                        uses += 1
                        anchors += pos + 1 - group < first
                    uses += observed and pooled > attention['top'] // group
    if end != int(initial) + predicted - 1:
        raise ValueError('incorrect successor count')
    return dict(requests=uses, current=end, earlier=anchors, independent=uses*width,
                shared=(end+anchors)*width, livePayload=max_live*width*features*struct.calcsize('<f'))


def verify(folder, decoder):
    model = json.loads(decoder.read_bytes())['admission']['prismModel']
    law = model['facets']['desiredState']['execution']['scalars']
    params = json.loads((Path(__file__).resolve().parents[1]/'.local/operands.json').read_bytes())['parameters']
    result = None
    for name in ['stream/candidate','host','cpu-reverse/host','stream/previous',
                 'control','cpu-reverse/control','stream-reverse/candidate','stream-reverse/previous']:
        trace = (folder/(name+'.log')).read_text()
        current = count(trace, params, law)
        if result is not None and result != current:
            raise ValueError('incomparable phase demand')
        result = current
    print('Derived phase demand',result)
    rows = (folder/'rows.log').read_text()
    checks = re.findall(r'^VERIFIED (\d+) softplus inputs, (\d+) circular pairs, (\d+) shared position scans$',rows,re.M)
    if (not checks or len(checks) != len(re.findall('^VERIFIED$',rows,re.M))
            or len(set(checks)) != 1 or min(map(int,checks[0])) <= 0):
        raise ValueError('missing numerical differential')


if __name__ == '__main__':
    verify(Path(sys.argv[1]),Path(sys.argv[2]))
