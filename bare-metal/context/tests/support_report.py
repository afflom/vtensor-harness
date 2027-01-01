"""Reconstruct the comparison from both launch orders and linked receipts."""
import argparse
import json
from pathlib import Path
import re


def read(path):
    return json.loads(path.read_bytes())


def check(value, message):
    if not value:
        raise ValueError(message)


def flow(path):
    proof = read(path)
    names = set()
    lengths = []
    joins = 0
    for index, record in enumerate([*proof.get('prior', []), proof]):
        receipt = record['verification']
        check(receipt['verified'] and not receipt['contradictions'], 'invalid flow')
        part = record['checkpoint']
        steps = [step['id'] for step in part['steps']]
        check(len(steps) == part['totalSteps'], 'missing step')
        lengths.append(len(steps))
        if index:
            check(steps.pop(0) == 'import', 'missing continuation')
            joins += 1
        for step in steps:
            check(step != 'import' and step not in names, 'duplicate step')
            names.add(step)
    check(sum(lengths) == joins + len(names), 'inconsistent receipt coverage')
    return dict(checkpointSteps=lengths, imports=joins, logical=len(names))


def once(pattern, text):
    values, = re.findall('^'+pattern+'$', text, re.M)
    return values


def guest(folder, tag, report):
    trial = report[folder.name][tag]
    text = (folder/(tag+'.log')).read_text()
    live = json.loads(once(r'PARTITION \S+ (\[.*\])', text))
    built, shared, terms, uses, size, ticks = map(int, once(
        r'PARTIAL built_blocks (\d+) shared_blocks (\d+) terms (\d+) uses (\d+) bytes (\d+) bind_ticks (\d+)', text))
    blocks, stream = map(int, once(r'STREAM blocks (\d+) ticks (\d+)', text))
    check((blocks, stream) == (trial['streamedBlocks'], trial['streamTicks']), 'unbound matrix work')
    return dict(firstSeconds=trial['firstSeconds'], totalSeconds=round(
        trial['firstSeconds']+sum(trial['followingSeconds']), 6), blocks=blocks,
        streamTicks=stream, grants=live[5], peakLive=live[2], tables=built,
        sharedBlocks=shared, terms=terms, uses=uses, cumulativeBytes=size, bindTicks=ticks)


def native(path):
    first, total = once(r'length +.*?, ([\d.]+)s to first text, ([\d.]+)s total', path.read_text())
    return dict(firstSeconds=float(first), totalSeconds=float(total))


def slot(previous, candidate):
    return dict(previous=previous, candidate=candidate,
                elapsedRatio=round(candidate['totalSeconds']/previous['totalSeconds'], 6))


def inventory(path):
    record = read(path)
    provider = record['programs']['provider']
    regions = provider['regions']
    totals = {key: sum(row['operations'].get(key, 0) for row in regions) for key in ('br', 'blr')}
    check(sum(totals.values()) == sum(len(r['registerTransfers']) for r in regions), 'indirect control')
    counts = record['summary']['counts']
    check(all(c['required'] == c['established'] + c['open'] for c in counts.values()), 'invalid inventory')
    return dict(image=provider['image'], words=sum(r['words'] for r in regions),
                indirect=totals, obligations=counts)


def derive(path):
    report = read(path/'result.json')
    controls, = [p.parent for p in path.parent.glob('*/result.json')
                 if read(p)['candidate']['firmware'] == report['previous']['firmware']]
    previous = inventory(controls/'completion.json')
    candidate = inventory(path/'completion.json')
    check(previous['image'] == report['previous']['firmware'] and
          candidate['image'] == report['candidate']['firmware'], 'unbound firmware')
    ordinary, reverse = path/'stream', path/'stream-reverse'
    # continuation.py starts the control first. targets.py starts the
    # candidate first. Both experiments then reverse that ordering.
    slots = [slot(guest(a, 'previous', report), guest(b, 'candidate', report))
             for a,b in [(ordinary, reverse), (reverse, ordinary)]]
    host = [slot(native(a/'control.log'), native(b/'host.log'))
            for a,b in [(path/'cpu-reverse', path), (path, path/'cpu-reverse')]]
    # The packed kernel computes the middle digit of two paired terms.
    # A source change to either premise requires a fresh physical argument.
    src = Path(__file__).resolve().parents[1]/'src'
    check('const CORRECTION_PRODUCTS: usize = dual::PAIRS;' in (src/'packed.rs').read_text(),
          'unknown direct correction')
    group = int(once(r'    assert!\(SUMS == PAIRS \* (\d+)\);', (src/'dual.rs').read_text()))
    # The realized mix can differ between executions of the same
    # observation. Preserve both integer work deltas in that case.
    law = read(path/'continuation.json')['witness'].get('algebra')
    if law:
        from continuity import placements
        for pair, folder in zip(slots, (reverse, ordinary), strict=True):
            record = pair['candidate']
            contract = law['contract']
            observed = placements((folder/'candidate.log').read_text(), contract['formats'])
            def total(key):
                return sum(v[key] for v in observed.values())
            check(total('indexed')*contract['domain']['size'] == record['uses'], 'unpriced lookups')
            check(total('bindings') == record['tables']+record['sharedBlocks'], 'unpriced bindings')
            check(total('built') == record['tables'], 'unpriced constructions')
            check(total('bindingTicks')+total('buildTicks') == record['bindTicks'], 'overlapping preparation')
            record['placement'] = observed
    savings = []
    for pair in slots:
        latest, prior = pair['candidate'], pair['previous']
        direct, remainder = divmod(latest['uses'] - prior['uses'], group)
        check(not remainder, 'partial paired product')
        savings.append(direct - (latest['terms'] - prior['terms']))
    if law:
        saved = savings
    else:
        saved, = set(savings)
    return dict(previous=previous, candidate=candidate, guestLaunchSlots=slots,
                nativeLaunchSlots=host, packedTermsPerMultiply=group,
                derivedCorrectionProductsAvoided=saved,
                flows={name:flow(path/(name+'-flow.json')) for name in ('physical','custody')})


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    args = parser.parse_args()
    print(json.dumps(derive(args.directory.resolve()), sort_keys=True, indent=2))
