"""Reconstruct concurrent ownership at the guest's publication barriers."""
import json
from pathlib import Path
import re
import sys


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def account(trace, mapping, origin):
    def rows(key, pattern):
        values = re.findall('^'+key+' '+pattern+'$', trace, re.M)
        require(len(values) == len(re.findall('^'+key+' ', trace, re.M)), 'invalid '+key)
        return values

    physical, = rows('PHYSICAL', r'ram_bytes (\d+) rom_bytes (\d+) rom_base (\d+)')
    private, sealed, boundary = map(int, physical)
    boot, = rows('BOOT', r'bank (\d+) input_end (\d+) secondary (\d+) heap (\d+) limit (\d+)')
    bank, end, secondary, heap, limit = map(int, boot)
    page = mapping['pageBytes']
    require(page > 0 and rows('ATTACH', r'(\w+) pages (\d+)') ==
            [(mapping['seal'], str(mapping['pageCount']))], 'wrong mapping identity')
    require(origin < bank < end <= secondary <= heap < limit == boundary == origin + private,
            'overlapping boot and shared address domains')
    require(sealed == mapping['mappingBytes'] == mapping['pageCount']*page+mapping['directoryBytes'],
            'unaccounted immutable mapping')
    events = []
    settled, = rows('DONE', r'requests (\d+) state Cold')
    # Scope to ordinary evaluation frames. Checkpoint lifecycle frames have
    # no post-settlement extent counter. No observations are inferred there.
    ordinals = list(map(int, rows('SETTLED', r'(\d+) Ready')))
    require(all(n==i for i,n in enumerate(ordinals,1)), 'out-of-order settlement')
    frames = re.split(r'^SETTLED \d+ Ready$', trace, flags=re.M)[:-1]
    require(len(frames) == int(settled), 'wrong number of settlements')
    for i, chunk in enumerate(frames, 1):
        if '\nRESET\n' in chunk:
            require('CONTINUATION ' not in chunk and 'EXTENTS ' not in chunk, 'invalid reset')
            continue

        def one(pattern):
            row, = re.findall('^'+pattern+'$', chunk, re.M)
            return row

        live, occupied, *_ = json.loads(one(r'PARTITION \S+ (\[.*\])'))
        slots = int(one(r'OWNERSHIP heap_pages_returned \d+ capacity_before \d+ capacity_after (\d+)'))
        resident = int(one(r'EXTENTS .* resident_pages (\d+)'))
        published = int(one(r'TRANSPORT .* capacity (\d+)'))
        shared = int(one(r'RESIDENCY shared_pages (\d+) .*'))
        require(0 <= live <= occupied and 0 <= resident <= slots == published,
                'resident pages exceed published grant')
        available = max(0, limit//page - (heap+occupied+page-1)//page)
        require(shared == mapping['pageCount'] and slots <= available,
                'mapping or heap charged to private slots')
        values = dict(imageAndPrimaryStack=bank-origin, bootInputs=end-bank, alignment=secondary-end,
                      workerStacks=heap-secondary, heapPayload=live, heapOverhead=occupied-live,
                      unassignedPrivate=limit-heap-occupied-slots*page, retainedPrivate=resident*page,
                      unusedGrant=(slots-resident)*page, sharedMapping=sealed)
        require(min(values.values()) >= 0 and sum(values.values()) == private+sealed,
                'incomplete physical partition')
        events.append(dict(frame=i, bytes=values, assigned=heap-origin+occupied+resident*page+sealed))
    require(len(events) == trace.count('\nEXTENTS '), 'missing placement barrier')
    return events


def verify(root, origin):
    mapping = json.loads((root/'readiness.json').read_bytes())
    results = json.loads((root/'result.json').read_bytes())
    require(results['decoder'] == mapping['decoder'], 'unbound shared placement')
    receipts = {}
    cases = set(mapping['execution'])
    if 'stream-reverse' in results:
        cases.add('stream-reverse/candidate')
    for case in sorted(cases):
        trace = (root/(case+'.log')).read_text()
        require(re.findall(r'^DECODER (\S+)$', trace, re.M) == [mapping['decoder']], 'decoder substitution')
        receipts[case] = account(trace, mapping, origin)
        if case in mapping['execution']:
            require(len(receipts[case]) == len(mapping['execution'][case]), 'incomplete execution history')
    trace = (root/'stream/candidate.log').read_text()
    slots = int(re.search(r'capacity_after (\d+)', trace)[1])
    for damaged in (re.sub(r'resident_pages \d+', 'resident_pages '+str(slots+1), trace),
                    re.sub(r'^ATTACH \w+', 'ATTACH altered', trace, flags=re.M),
                    re.sub(r'^SETTLED \d+', 'SETTLED 0', trace, flags=re.M),
                    re.sub(r'rom_base (\d+)', lambda m: 'rom_base '+str(int(m[1])-1), trace),
                    re.sub(r'capacity_after \d+', 'capacity_after 0', trace),
                    re.sub(r'^EXTENTS .*$', '', trace, count=1, flags=re.M)):
        try:
            account(damaged, mapping, origin)
        except ValueError:
            continue
        raise ValueError('accepted inconsistent placement')
    return receipts


if __name__ == '__main__':
    board = json.loads((Path(__file__).resolve().parents[1]/'system/board.json').read_bytes())
    memory = board['admission']['prismModel']['facets']['desiredState']['execution']['memory']
    print(json.dumps(verify(Path(sys.argv[1]), memory['ram']), indent=2, sort_keys=True))
