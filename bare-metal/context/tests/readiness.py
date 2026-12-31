"""Reconstruct the sealed page set from admitted consumers, independently of the linker."""
from collections import defaultdict
from hashlib import sha256
from itertools import groupby
from pathlib import Path
import argparse
import json
import re

base = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads((base/path).read_text())


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def classify(graph, stages, parameters, relations, *, domains=None):
    # Identify demand through stage membership and declared selection. In
    # particular a stride is a physical property, not evidence of routing.
    active = {s['layer']: set(s['ports']) for s in stages}
    require(len(stages) == len(active) and
            sorted(active) == list(range(parameters['layers'] - parameters['predictions'])),
            'inconsistent stage domain')
    global_names = set(relations['layout']['input'] + relations['layout']['readout'])
    page = graph['page']
    spans = []
    pages = set()
    for name, (start, length, _, _, _, count, pitch) in graph['bindings'].items():
        layer = None
        label = name
        if name not in global_names:
            block, ordinal, label = name.split('.', 2)
            layer = int(ordinal)
            require(block == 'blk' and 0 <= layer < parameters['layers'], 'unknown layer')
        else:
            global_names.remove(name)
        port = label.removesuffix('.weight').replace('.', '_')
        if layer is not None and layer not in active:
            kind = 'outsideObservation'
        else:
            if layer is not None:
                require(port in active[layer], 'unknown or duplicate stage consumer')
                active[layer].remove(port)
            if port in relations['groups']['routed']:
                kind = 'selected'
            elif port in relations['conditional']:
                kind = 'conditional'
            else:
                kind = 'invariant'
        width, partial = divmod(length, count)
        require(width and not partial and (count == 1 or pitch >= width), 'invalid extent')
        for i in range(count):
            lo = start + pitch*i
            hi = lo + width
            require(0 <= lo < hi <= graph['bytes'], 'outside image')
            spans.append((kind, name, lo, hi))
            if kind == 'invariant':
                pages.update(range(lo//page, (hi-1)//page + 1))
    require(not global_names and not any(active.values()), 'missing operand')
    cursor = 0
    for _, _, lo, hi in sorted(spans, key=lambda entry: entry[2]):
        require(lo == cursor, 'physical gap or overlap')
        cursor = hi
    # The address space is covered without overlapping credit for shared pages.
    runs = []
    for _, group in groupby(enumerate(sorted(pages)), lambda p: p[1]-p[0]):
        indexes = [entry[1] for entry in group]
        runs.append([indexes[0], indexes[-1]+1])
    charges = defaultdict(lambda: dict(operands=0, bytes=0, mappedBytes=0))
    names = set()
    for kind, name, lo, hi in spans:
        entry = charges[kind]
        entry['operands'] += int(name not in names)
        names.add(name)
        entry['bytes'] += hi-lo
        for i in range(lo//page, (hi-1)//page+1):
            if domains is not None:
                domains[kind].add(i)
            if i in pages:
                entry['mappedBytes'] += min(hi, (i+1)*page) - max(lo, i*page)
    require(sum(x['bytes'] for x in charges.values()) == graph['bytes'], 'unaccounted data')
    covered = sum(x['mappedBytes'] for x in charges.values())
    tail = -graph['bytes'] % page if (graph['bytes']-1)//page in pages else 0
    require(covered + tail == len(pages)*page, 'unaccounted mapping')
    return runs, dict(pageBytes=page, pageCount=len(pages), paddingBytes=tail,
                      directoryBytes=page, mappingBytes=(len(pages)+1)*page,
                      demand=dict(sorted(charges.items())))


def verify(trace, pins, graph, runs, bill):
    def one(pattern):
        match, = re.findall('^'+pattern, trace, re.M)
        return match
    require(one(r'DECODER (\S+)') == pins['decoder'], 'wrong decoder')
    root, length = one(r'image (\S+) coefficients (\d+)')
    require(int(length) == graph['bytes'], 'wrong coefficient length')
    coordinates = [graph['page'], *(x for run in runs for x in run)]
    seal = sha256(root.encode('ascii') + b''.join(x.to_bytes(8, 'little') for x in coordinates)).hexdigest()
    attached = one(r'ATTACH (\w+) pages (\d+)')
    sealed = one(r'SEALED (\w+) pages (\d+) bytes (\d+)')
    require(attached == (seal, str(bill['pageCount'])) and
            sealed == (*attached, str(bill['mappingBytes'])) and
            one(r'PHYSICAL .* rom_bytes (\d+)') == sealed[2], 'unbound physical mapping')
    require(trace.index('\nSEALED ') < trace.index('\nATTACH ') < trace.index('\nREADY Ready'),
            'late mapping')
    return root, seal


def acquisition(trace, law, runs, bill):
    """Replay the placement optimum from the published measurements.

    The union of all boundaries, not a sum of span counts, gives the exact
    number of pieces. The issuer authenticates the law separately.
    """
    match, = re.findall(r'^ACQUISITION (\w+) capacity (\d+) participants (\d+) pages (\d+) '
                        r'peak (\d+) spans (\d+) plan_ns (\d+) stage_ns (\d+) join_ns (\d+) cpu_ns (\d+)$',
                        trace, re.M)
    address = sha256(json.dumps(law,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    require(match[0]==address and trace.count('\nACQUISITION ')==1 and
            trace.index('\nACQUISITION ')<trace.index('\nSEALED ')<trace.index('\nATTACH '),
            'unbound acquisition or publication out of order')
    cap,count,n,peak,spans,plan,stage,join,cpu = map(int,match[1:])
    require(n==bill['pageCount'] and 0<count<=cap and count<=n,'observation grant')
    require((peak-1)*cap<n<=peak*cap and (count-1)*peak<n<=count*peak,
            'nonminimal observations or grants')
    offsets = {0}
    total = 0
    for begin,end in runs:
        total += end-begin
        offsets.add(total)
    require(total==n,'incomplete source')
    offsets.update(k*n//count for k in range(count))
    require(len(offsets)-1==spans,'lost intersection')
    seconds, = re.findall(r'^SEALED .* prepare_seconds ([0-9.]+)$',trace,re.M)
    # The launcher rounds seconds to six fractional digits. CPU includes
    # concurrent threads, so only nonoverlapping elapsed spans compose.
    require(min(plan,stage,join,cpu)>0 and
            plan+stage+join<=round(float(seconds)*10**9)+500,'inconsistent preparation clock')
    return dict(capacity=cap,participants=count,peakPages=peak,intersections=spans,
                planNs=plan,stageNs=stage,observationNs=join,workerCpuNs=cpu)


def resolutions(trace, bill):
    """Separate logical operand consumption from actual provider transfers."""
    def rows(pattern):
        return [tuple(map(int, row)) for row in re.findall('^'+pattern, trace, re.M)]
    events = zip(rows(r'TRANSPORT logical (\d+) fills (\d+) '),
                 rows(r'SOURCE mapped_bytes (\d+) raw_bytes (\d+)'),
                 rows(r'INTEGRITY sealed_pages (\d+) checked_pages (\d+)'),
                 rows(r'RESIDENCY shared_pages (\d+) shared_fills (\d+) '),
                 rows(r'EXTENTS reads \d+ verified (\d+) direct_bytes (\d+) transient_bytes (\d+) '),
                 rows(r'CONTRACTIONS .* fills (\d+) distinct_pages (\d+)'),
                 rows(r'CONTINUATION reused (\d+) added (\d+)'), strict=True)
    result = []
    for transport, source, integrity, resident, received, claims, causal in events:
        logical, fills = transport
        mapped, other = source
        sealed, checked = integrity
        shared, fetched = resident
        verified, direct, transient = received
        require(shared == bill['pageCount'] and fetched == 0 and sealed <= shared,
                'sealed pages reloaded or unaccounted')
        require(mapped + other == logical, 'logical byte count')
        require(fills == verified == checked == claims[0] and
                direct + transient == verified*bill['pageBytes'], 'physical byte count')
        result.append(dict(reused=causal[0], added=causal[1], fromMapping=mapped, otherLogical=other,
                           filledPages=fills, distinctPages=claims[1], directBytes=direct,
                           transientBytes=transient))
    require(len(result) == len(re.findall('^END ', trace, re.M)) and
            len(result) + len(re.findall('^RESET$', trace, re.M)) ==
            len(re.findall('^SETTLED ', trace, re.M)), 'unaccounted resolution')
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--linked', action='store_true', help='also compare live linker output')
    parser.add_argument('--archive', type=Path, help='verify an archived qualification with its original pins')
    parser.add_argument('--records', type=Path, help='fresh qualification folder for this decoder')
    args = parser.parse_args()
    if args.archive:
        require(not args.records and not args.linked and args.archive.resolve().parent == base/'checks',
                'archived qualifications require their tracked records')
        records = args.archive.resolve()
        pins = read(records/'provider.json')
        model = read(records/'decoder.json')['admission']['prismModel']
    else:
        from series import current
        records = args.records.resolve() if args.records else current()
        pins = read('checks/provider.json')
        model = read('system/decoder.json')['admission']['prismModel']
    plan = base/'.local/system'
    graph = read(plan/'graph.json')
    require(model['modelKappa'] == pins['decoder'], 'unbound decoder')
    relations = model['facets']['desiredState']['execution']['relations']
    runs, bill = classify(graph, read(plan/'stages.json'), read('.local/operands.json')['parameters'], relations)
    traces = {name: (records/(name+'.log')).read_text()
              for name in ('board','pressure','resume','candidate','reverse/candidate','stream/candidate')}
    (root, seal), = {verify(trace, pins, graph, runs, bill) for trace in traces.values()}
    desired = model['facets']['desiredState']
    if 'acquisition' in desired:
        bill['acquisition'] = {name: acquisition(trace,desired['acquisition'],runs,bill)
                               for name,trace in traces.items()}
    bill['execution'] = {name: resolutions(trace, bill) for name, trace in traces.items()}
    if args.linked:
        require(read(plan/'shared.json') == runs and (plan/'root').read_text() == root,
                'linked coverage disagrees with dependencies')
    print(json.dumps(dict(decoder=pins['decoder'], image=root, seal=seal, **bill), indent=2))
