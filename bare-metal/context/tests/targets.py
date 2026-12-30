"""Compare the emitted activation and projection programs on both CPU targets."""
import argparse
import json
from pathlib import Path
import re
import subprocess

base = Path(__file__).resolve().parents[1]


def lines(trace, name):
    return re.findall('^' + name + ' (.+)$', trace, re.M)


def compare(records, trace, output):
    board = (records/'stream/candidate.log').read_text()
    result = json.loads((records/'result.json').read_text())
    candidate = result['stream']['candidate']
    if lines(trace, 'DECODER') != [result['decoder']]:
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
    if output != (records/'stream/candidate.out').read_bytes():
        raise ValueError('different emitted bytes')
    if lines(trace, 'DONE') != ['requests 1 state Cold']:
        raise ValueError('unsettled execution')
    if not re.search(r'^SETTLED 1 prior 0 input '+added+r' stop false .* state Ready$', trace, re.M):
        raise ValueError('different initial demand or settlement')
    print('Matched', len(events)*candidate['scoresPerReadout'], 'scores across CPU targets')


def run(records, image, dest):
    board = json.loads((records/'result.json').read_text())['stream']['candidate']
    ram, remainder = divmod(board['privateBytes'], 1 << 20)
    if remainder:
        raise ValueError('inexact cache grant')
    text = (base/'checks/shared/raw.txt').read_text().strip()
    proc = subprocess.run([base/'target/release/prism-chat', '--image', image,
                           '--raw', '--trace', '--ram', str(ram),
                           '--tokens', str(len(board['scoreDigests']))],
                          input=(text+'\n/quit\n').encode(), capture_output=True, check=True)
    dest.mkdir()
    (dest/'host.log').write_bytes(proc.stderr)
    (dest/'host.out').write_bytes(proc.stdout)
    compare(records, proc.stderr.decode(), proc.stdout)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('records', type=Path)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--run', nargs=2, type=Path, metavar=('IMAGE', 'NEW_DIRECTORY'))
    group.add_argument('--replay', type=Path)
    args = parser.parse_args()
    if args.run:
        from preinput import verify
        verify(args.run[0])
        run(args.records, *args.run)
    else:
        trace = (args.replay/'host.log').read_text()
        output = (args.replay/'host.out').read_bytes()
        compare(args.records, trace, output)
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
