"""Compare the emitted activation and projection programs on both CPU targets."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess

base = Path(__file__).resolve().parents[1]


def lines(trace, name):
    return re.findall('^' + name + ' (.+)$', trace, re.M)


def compare(records, trace, output, *, tag='candidate'):
    board = (records/'stream'/(tag+'.log')).read_text()
    result = json.loads((records/'result.json').read_text())
    candidate = result['stream'][tag]
    if tag == 'candidate' and lines(trace, 'DECODER') != [result['decoder']]:
        raise ValueError('foreign decoder')
    image, = re.findall(r'^image (blake3:[a-f0-9]{64}) coefficients ', board, re.M)
    plan, = re.findall(r'^ADMITTED [a-f0-9]{64} PLAN (blake3:[a-f0-9]{64}) pages ', trace, re.M)
    if image != plan:
        raise ValueError('different model operand identity')
    surface, = re.findall(r'^SURFACE ([a-f0-9]{64}) workers ', board, re.M)
    if re.findall(r'^SURFACE ([a-f0-9]{64}) workers ', trace, re.M) != [surface]:
        raise ValueError('different execution surface')
    for name in ('DECODER', 'ARITHMETIC', 'RANK', 'EQUATIONS', 'CONTINUATION'):
        if len(lines(board, name)) != 1 or lines(board, name) != lines(trace, name):
            raise ValueError('changed numerical binding ' + name)
    added, = re.findall(r'^CONTINUATION reused 0 added (\d+)$', board, re.M)
    events = lines(trace, 'prediction')
    if not events or events != lines(board, 'prediction'):
        raise ValueError('changed prediction')
    scores = [re.fullmatch(r'(\d+) token \d+ scores (\d+) (blake3:[0-9a-f]+) bytes .+', e)
              for e in events]
    if any(not m or int(m[1]) != i or int(m[2]) != candidate['scoresPerReadout']
           for i, m in enumerate(scores, int(added)-1)):
        raise ValueError('incomplete numerical readout')
    if [m[3] for m in scores] != candidate['scoreDigests']:
        raise ValueError('readout mismatch')
    if output != (records/'stream'/(tag+'.out')).read_bytes():
        raise ValueError('different emitted bytes')
    if lines(trace, 'DONE') != ['requests 1 state Cold']:
        raise ValueError('unsettled execution')
    if not re.search(r'^SETTLED 1 prior 0 input '+added+r' stop false .* state Ready$', trace, re.M):
        raise ValueError('different initial demand or settlement')
    print('Matched', len(events)*candidate['scoresPerReadout'], 'scores across CPU targets')


def run(records, image, dest, *, executable, tag):
    board = json.loads((records/'result.json').read_text())['stream'][tag]
    ram, remainder = divmod(board['privateBytes'], 1 << 20)
    if remainder:
        raise ValueError('inexact cache grant')
    text = (base/'checks/shared/raw.txt').read_text().strip()
    receipt = records/'host-alphabet.json'
    if tag=='candidate' and receipt.exists():
        if sha256(executable.read_bytes()).hexdigest()!=json.loads(receipt.read_bytes())['firmware']:
            raise ValueError('different linked host dictionary executable')
    proc = subprocess.run([executable, '--image', image,
                           '--raw', '--trace', '--ram', str(ram),
                           '--tokens', str(len(board['scoreDigests']))],
                          input=(text+'\n/quit\n').encode(), capture_output=True, check=True)
    compare(records, proc.stderr.decode(), proc.stdout, tag=tag)
    stem = 'host' if tag=='candidate' else 'control'
    for suffix,data in [('.log',proc.stderr),('.out',proc.stdout)]:
        with (dest/(stem+suffix)).open('xb') as f:
            f.write(data)


def controls(records, folder):
    trace = (folder/'control.log').read_text()
    compare(records, trace, (folder/'control.out').read_bytes(), tag='previous')
    current = (folder/'host.log').read_text()
    for pattern in [r'^SURFACE .* workers (\d+)$',r'^ADMITTED .* pages (\d+)$',
                    r'^CONTRACTIONS .* streamed_bytes (\d+) ', r'^SHARING evaluated (\d+) ']:
        value, = re.findall(pattern,current,re.M)
        if re.findall(pattern,trace,re.M) != [value]:
            raise ValueError('different host workload or grant')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('records', type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--run', nargs=2, type=Path, metavar=('IMAGE', 'NEW_DIRECTORY'))
    group.add_argument('--control', nargs=3, type=Path, metavar=('PREVIOUS_BINARY','IMAGE','HOST_RESULTS'))
    group.add_argument('--reverse', nargs=3, type=Path, metavar=('PREVIOUS_BINARY','IMAGE','NEW_DIRECTORY'))
    group.add_argument('--replay', type=Path)
    args = parser.parse_args()
    if args.run:
        from preinput import verify
        verify(args.run[0])
        args.run[1].mkdir()
        run(args.records, *args.run, executable=base/'target/release/prism-chat', tag='candidate')
    elif args.reverse:
        binary,image,results=args.reverse
        results.mkdir()
        run(args.records,image,results,executable=binary.resolve(),tag='previous')
        run(args.records,image,results,executable=base/'target/release/prism-chat',tag='candidate')
        controls(args.records,results)
    elif args.control:
        binary,image,results=args.control
        run(args.records,image,results,executable=binary.resolve(),tag='previous')
        controls(args.records,results)
    else:
        trace = (args.replay/'host.log').read_text()
        output = (args.replay/'host.out').read_bytes()
        compare(args.records, trace, output)
        if lines(trace,'ORDERED'):
            controls(args.records,args.replay)
        changes = ['SURFACE ', ' PLAN ', 'DECODER ', 'EQUATIONS ', 'prediction ',
                   'CONTINUATION reused ', 'SETTLED 1 prior ', 'DONE requests ']
        cases = [(trace.replace(label, label+'0', 1), output) for label in changes]
        digest = lines(trace, 'prediction')[0].split('blake3:')[1].split()[0]
        changed = ('0' if digest[0] != '0' else '1') + digest[1:]
        cases.extend([(trace, output+b'!'), (trace.replace(digest, changed, 1), output)])
        for edited, text in cases:
            try:
                compare(args.records, edited, text)
            except ValueError:
                continue
            raise ValueError('altered host receipt accepted')
