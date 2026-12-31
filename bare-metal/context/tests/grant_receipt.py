"""Replay physical admission independently of the Rust evaluator and emitter."""
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
MIB = 1 << 20


def one(pattern, trace):
    (value,) = re.findall('^' + pattern + '$', trace, re.M)
    return value


def occupied(trace):
    ram = int(one(r'PHYSICAL ram_bytes (\d+) .*', trace))
    first = int(re.search(r'^BACKING physical (\d+) unresolved ', trace, re.M)[1])
    if not 0 < first < ram:
        raise ValueError('invalid initial working interval')
    return ram - first


def boundaries(reference):
    first, final = thresholds(reference)
    return [(size, 'boundary-'+str(size)) for size in range(first+1, final)]


def capture(directory, launcher):
    # Measure mandatory occupancy on this provider. Use the VM's smallest
    # integral MiB grant covering that footprint. Never change the model.
    reference = (directory/'pressure.log').read_text()
    size = occupied(reference)
    ram = (size + MIB - 1) // MIB
    prompt = (ROOT/'checks/shared/raw.txt').read_text().strip()
    fixed, final = thresholds(reference)
    probes = [(ram,'refusal'), (ram+1,'adjacent'), (fixed,'matrix'),
              *boundaries(reference), (final,'split')]
    for size, name in probes:
        extra = size - ram
        test = subprocess.run([sys.executable, launcher, '--trace', '--ram', str(ram + extra),
                               '--raw', '--tokens', '1', prompt, '/new', '/quit'],
                              capture_output=True, text=True)
        trace = test.stderr.split('qemu-system-')[0]
        if name == 'split':
            test.check_returncode()
            split(reference, trace)
        else:
            if test.returncode != 1 or test.stdout:
                raise ValueError('capacity request published output or was not refused')
            refusal(directory, trace, extra)
        with (directory/(name+'.log')).open('x') as output:
            output.write(trace)


def quote(trace):
    physical, fixed = map(int, re.search(r'^BACKING physical (\d+) unresolved (\d+)$', trace, re.M).groups())
    n, growth = map(int, re.search(r'^SUCCESSORS live (\d+) growth (\d+)$', trace, re.M).groups())
    page, scores = map(int, re.search(r'^GRANT suffix \d+ available \d+ transfer (\d+) scores (\d+) ', trace, re.M).groups())
    return n, physical, fixed, growth, page, scores


def thresholds(reference):
    n, _, fixed, growth, page, scores = quote(reference)
    if not n or not growth or not fixed:
        raise ValueError('fixture has no initial growth')
    minimum = occupied(reference) + page + scores + fixed
    return ((minimum + MIB-1)//MIB, (minimum + growth + MIB-1)//MIB)


def split(reference, trace):
    for label in ('firmware', 'DECODER', 'CONTRACT', 'ATTACH', 'PLATFORM'):
        if one(label+' (.*)', reference) != one(label+' (.*)', trace):
            raise ValueError('different split admission: '+label)
    n, physical, fixed, growth, page, scores = quote(trace)
    ram = int(one(r'PHYSICAL ram_bytes (\d+) .*', trace))
    expected = re.search(r'^prediction (.*)$', reference, re.M)[1]
    if ram != thresholds(reference)[1]*MIB or thresholds(trace)[1]*MIB != ram:
        raise ValueError('wrong split guest size')
    if quote(trace)[2:] != quote(reference)[2:] or physical < fixed + growth + page + scores:
        raise ValueError('unexplained admission')
    if one(r'TEXT (.*)', trace) != re.search(r'^TEXT (.*)$', reference, re.M)[1]:
        raise ValueError('different published bytes')
    settlements = re.findall(r'^(?:SETTLED|READY|RESET|FAIL|REJECT).*$', trace, re.M)
    if settlements != ['READY Ready', 'SETTLED 1 Ready', 'READY Ready',
                       'RESET', 'SETTLED 2 Ready', 'READY Ready']:
        raise ValueError('invalid settlement across split')
    if one(r'prediction (.*)', trace) != expected or one(r'DONE (.*)', trace) != 'requests 2 state Cold':
        raise ValueError('numerical or settlement divergence')
    spans = re.findall(r'^frontier (\d+)\.\.(\d+) ', trace, re.M)
    if len(spans) < 2 or spans[0][0] != '0' or int(spans[-1][1]) != n or any(
            a[1] != b[0] for a,b in zip(spans, spans[1:])):
        raise ValueError('missing causal partition')
    start, end = map(int, one(r'BOOT .* heap (\d+) limit (\d+)', trace))
    snapshots = [json.loads(x) for x in re.findall(r'^PARTITION \S+ (\[.*\])$', trace, re.M)]
    if len(snapshots) != 2 or any(row[-1] for row in snapshots):
        raise ValueError('unsettled or refused physical allocation')
    quoted = physical - fixed - growth - page - scores
    remaining = end - start - max(row[4] for row in snapshots)
    if remaining < 0:
        raise ValueError('exceeded heap')
    return dict(bytes=ram, positions=n, intervals=spans, growth=growth,
                readoutSlack=quoted, beforeAlignment=remaining)


def refusal(directory, trace, extra=0):
    reference = (directory/'pressure.log').read_text()
    for label in ('firmware', 'DECODER', 'CONTRACT', 'ATTACH', 'PLATFORM'):
        if one(label+' (.*)', reference) != one(label+' (.*)', trace):
            raise ValueError('different physical admission authority: '+label)
    size = occupied(reference)
    ram = int(one(r'PHYSICAL ram_bytes (\d+) .*', trace))
    if not ram - MIB < size + extra*MIB <= ram:
        raise ValueError('not the occupancy-derived guest')
    if bool(int(one(r'CONTEXT declared \d+ batch (\d+) .*', trace))) != bool(extra):
        raise ValueError('unexpected initial position capacity')
    start, end = map(int, one(r'BOOT .* heap (\d+) limit (\d+)', trace))
    n, free, page, logits = map(int, one(
        r'GRANT suffix (\d+) available (\d+) transfer (\d+) scores (\d+) result Err\("capacity"\)', trace))
    result = json.loads((directory/'result.json').read_text())
    pages, direct, transient = map(int, re.search(
        r'^EXTENTS reads \d+ verified (\d+) direct_bytes (\d+) transient_bytes (\d+) ', reference, re.M).groups())
    physical, charge = map(int, one(r'BACKING physical (\d+) unresolved (\d+)', trace))
    expected = int(re.search(r'^BACKING physical \d+ unresolved (\d+)$', reference, re.M)[1])
    demand, _, _, growth, _, _ = quote(trace)
    if (demand != n or quote(reference)[2:] != quote(trace)[2:] or thresholds(trace) != thresholds(reference)):
        raise ValueError('different physical dependencies')
    if not (0 < physical <= end-start and charge == expected and
            (physical >= charge+page+logits) == (extra > 1) and
            free == max(physical-charge-growth, 0) and (physical >= page+logits) == bool(extra)):
        raise ValueError('invalid first-write charge or pressure boundary')
    if not (pages > 0 and page * pages == direct + transient and n > 0 and 0 <= free < page + logits and free <= end - start and
            logits == result['candidate']['scoresPerReadout'] * 4):
        raise ValueError('unexplained refusal')
    if any(re.search('^'+name+' ', trace, re.M) for name in
           ('prediction', 'TEXT', 'frontier', 'CONTINUATION', 'FAIL')):
        raise ValueError('irreversible effect on failure')
    ordered = re.findall(r'^(?:GRANT |REFUSAL |REJECT |SETTLED |RESET|READY |DONE ).*$', trace, re.M)
    if len(ordered) != 10 or ordered[0] != 'READY Ready' or not ordered[1].startswith('GRANT ') or ordered[2:] != [
            'REFUSAL CancelActive', 'REJECT capacity', 'SETTLED 1 Ready', 'READY Ready',
            'RESET', 'SETTLED 2 Ready', 'READY Ready', 'DONE requests 2 state Cold']:
        raise ValueError('missing refusal, recovery or clean shutdown')
    for key in ['CONTRACTIONS', 'SCHEDULE', 'SOURCE', 'HISTORY', 'INTEGRITY', 'DELIVERY']:
        if any(int(v) for v in re.findall(r'\d+', one(key+' (.*)', trace))):
            raise ValueError('unadmitted work: '+key)
    peaks = [json.loads(v) for v in re.findall(r'^PARTITION \S+ (\[.*\])$', trace, re.M)]
    if len(peaks) != 2 or any(row[-1] or row[4] > end-start for row in peaks):
        raise ValueError('reached allocation refusal or exceeded guest memory')
    return dict(bytes=ram, physical=physical, unresolved=charge, available=free, transfer=page, scores=logits, peak=max(row[4] for row in peaks))


def verify(directory):
    trace = (directory/'refusal.log').read_text()
    rejected = refusal(directory, trace)
    for old, new in [('REJECT capacity','RESET'), ('RESET',''), ('REFUSAL CancelActive','REFUSAL Reject'),
                     ('GRANT suffix','prediction 0\nGRANT suffix'), ('SOURCE mapped_bytes 0','SOURCE mapped_bytes 1'),
                     ('batch 0','batch 1'), ('result Err','result Ok')]:
        try:
            refusal(directory, trace.replace(old, new, 1))
        except ValueError:
            continue
        raise ValueError('unnoticed refusal mutation: '+old)
    adjacent = (directory/'adjacent.log').read_text()
    rejected['adjacent'] = refusal(directory, adjacent, 1)
    for field in ('physical', 'unresolved', 'available', 'growth'):
        try:
            refusal(directory, re.sub(field+r' (\d+)', lambda m: field+' '+str(0 if field == 'physical' else int(m[1])+1), adjacent, count=1), 1)
        except ValueError:
            continue
        raise ValueError('unnoticed backing mutation: '+field)
    reference = (directory/'pressure.log').read_text()
    base = (occupied(reference) + MIB - 1)//MIB
    rejected['matrix'] = refusal(directory, (directory/'matrix.log').read_text(), thresholds(reference)[0]-base)
    for size,name in boundaries(reference):
        rejected[name] = refusal(directory, (directory/(name+'.log')).read_text(), size-base)
    admitted = (directory/'split.log').read_text()
    rejected['split'] = split(reference, admitted)
    for old, new in [('prediction 1 token ', 'prediction 1 token 0'), ('\nTEXT ', '\nTEXT extra '),
                     ('SETTLED 1 Ready', 'SETTLED 1 Cold'), ('frontier 0..', 'frontier 1..')]:
        try:
            split(reference, admitted.replace(old, new, 1))
        except ValueError:
            continue
        raise ValueError('unnoticed split mutation: '+old)
    return rejected


def report(directory, *, recorded=False):
    """Render only observed measurements, retaining the two launch orders."""
    bounds = verify(directory)
    evidence = json.loads((directory/'result.json').read_text())
    reference = evidence['stream']['previous']
    count = len(reference['scoreDigests'])
    rows = ['# Admission and execution measurements', '',
            'Each trial evaluates the same prompt. The elapsed columns start after activation. '
            'The rate covers the intervals following first text. Native times use the precision of the client log.', '',
            '| Target | First run | Image | Boot (s) | First text (s) | Total (s) | Following positions/s |',
            '| --- | --- | --- | ---: | ---: | ---: | ---: |']
    traffic = ['| Target | First run | Image | Blocks | Prepared | Avoided | Borrowed bytes | Stitched bytes |',
               '| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |']
    def append(target, order, label, log, boot, first, total):
        rate = (count-1)/(total-first)
        rows.append(f'| {target} | {order} | {label} | {boot} | {first:.2f} | {total:.2f} | {rate:.3f} |')
        work = one(r'SHARING evaluated (\d+) prepared (\d+) avoided (\d+) borrowed_bytes (\d+) stitched_bytes (\d+)', log)
        blocks, prepared, avoided, borrowed, stitched = map(int,work)
        if prepared+avoided != blocks:
            raise ValueError('unexplained block count')
        traffic.append(f'| {target} | {order} | {label} | {blocks:,} | {prepared:,} | {avoided:,} | {borrowed:,} | {stitched:,} |')
    for name,order in [('stream','control'),('stream-reverse','candidate')]:
        trial = evidence[name]
        for role,label in [('previous','control'),('candidate','candidate')]:
            row = trial[role]
            if row['scoreDigests'] != reference['scoreDigests']:
                raise ValueError('inconsistent trajectory')
            first = row['firstSeconds']
            append('ARM64 VM', order, label, (directory/name/(role+'.log')).read_text(),
                   format(row['bootSeconds'],'.3f'), first, first+sum(row['followingSeconds']))
    for folder,order in [('', 'candidate'), ('cpu-reverse','control')]:
        for name,label in [('control','control'),('host','candidate')]:
            log = (directory/folder/(name+'.log')).read_text()
            first,total = map(float,one(r'.* ([\d.]+)s to first text, ([\d.]+)s total',log))
            if re.findall(r'^prediction \d+ token \d+ scores \d+ (blake3:\w+)',log,re.M) != reference['scoreDigests']:
                raise ValueError('different native scores')
            append('Native',order,label,log,'—',first,total)
    rows += ['', f"Each complete trajectory matched {count*reference['scoresPerReadout']:,} scores by ordered digest.",
             '', *traffic, '', '## Private RAM and cold state', '',
             'The immutable mapping and external storage are separate from guest private RAM. '
             'The physical column measures the available interval at admission. The last column measures peak heap extent.', '',
             '| Guest | RAM (MiB) | Physical bytes | Matrix bytes | Growth bytes | Peak extent (bytes) |',
             '| --- | ---: | ---: | ---: | ---: | ---: |']
    for name in ('refusal','adjacent','matrix','split','pressure'):
        log = (directory/(name+'.log')).read_text()
        ram = int(one(r'PHYSICAL ram_bytes (\d+) .*',log)) // MIB
        _,physical,fixed,growth,_,_ = quote(log)
        peak = max(json.loads(x)[4] for x in re.findall(r'^PARTITION \S+ (\[.*\])$',log,re.M))
        rows.append(f'| [{name}]({name}.log) | {ram} | {physical:,} | {fixed:,} | {growth:,} | {peak:,} |')
    rows += ['', f"The split guest completed {bounds['split']['positions']} positions in "
             f"{len(bounds['split']['intervals'])} intervals. Its score digest and published bytes match the first pressure request.", '']
    predicted = bounds['split']['readoutSlack']
    observed = bounds['split']['beforeAlignment']
    # The first sealed report measured from the raw boot address. Preserve
    # that issued projection for verification. All new reports start at
    # the aligned partition base of their own uninstrumented split guest.
    label = 'aligned'
    if recorded and 'above the recorded peak heap extent' in (directory/'admission.md').read_text():
        label = 'recorded'
    else:
        contract = json.loads((directory/'custody.json').read_bytes())['contract']
        measured = (directory/'split.log').read_text()
        first, last = map(int,one(r'BOOT .* heap (\d+) limit (\d+)',measured))
        stride = contract['word']*len(contract['record'])
        observed -= -first % stride
        if not 0 <= observed <= last-first:
            raise ValueError('invalid aligned peak')
    rows += [f'The readout cut left {predicted:,} bytes after its quoted charges. '
             f'The smallest remaining interval above the {label} peak heap extent was {observed:,} bytes. '
             f'The difference was {predicted-observed:,} bytes. These measurements span different phases. '
             'A grant for the declared intervals does not bound the whole heap.', '']
    return '\n'.join(rows)


if __name__ == '__main__':
    directory = Path(sys.argv[1])
    if sys.argv[2:] == ['--report']:
        sys.stdout.write(report(directory))
        sys.exit()
    if len(sys.argv) == 3:
        capture(directory, sys.argv[2])
    print(json.dumps(verify(directory)))
