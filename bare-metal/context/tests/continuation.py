"""Compare all score digests after consuming a prefix and then generating."""
import argparse
from pathlib import Path
import re
import subprocess
import sys

def run(launcher, args, tag):
    command = [sys.executable, '-B', str(launcher), '--trace', '--raw',
               '--ram', str(args.ram), '--tokens', str(args.tokens), args.prompt, '/quit']
    result = subprocess.run(command, capture_output=True)
    (args.directory / (tag + '.log')).write_bytes(result.stderr)
    (args.directory / (tag + '.out')).write_bytes(result.stdout)
    result.check_returncode()
    return inspect(args.directory, tag)

def inspect(directory, tag):
    log = (directory / (tag + '.log')).read_text()
    def rows(key):
        return re.findall('^' + key + ' (.+)$', log, re.M)
    scores = rows('prediction')
    spans = rows('frontier')
    if ('DONE requests 1 state Cold' not in log or 'FAIL' in log or
            len(scores) < 2 or len(spans) < len(scores)):
        raise ValueError('need a completed continuation with at least two predictions')
    before_prediction = log.split('\nprediction ', 1)[0]
    prefix = re.findall(r'^frontier (\d+)\.\.(\d+) ', before_prediction, re.M)
    positions = sum(int(b) - int(a) for a,b in prefix)
    if positions <= 1:
        raise ValueError('test needs a multi-position input')
    if len(rows('image')) != 1 or len(rows('Prism(?= blake3)')) != 1:
        raise ValueError('missing model identity')
    if tag == 'candidate':
        omitted, = rows('BASIS')
        count = int(omitted.split('omitted_mlp_positions ')[1].split()[0])
        if count != positions - 1:
            raise ValueError('terminal demand disagrees with input')
    return rows('image'), rows('Prism(?= blake3)'), scores, (directory / (tag + '.out')).read_bytes()

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('previous', type=Path)
    parser.add_argument('candidate', type=Path)
    parser.add_argument('directory', type=Path)
    parser.add_argument('prompt')
    parser.add_argument('--reverse',action='store_true',help='run candidate before previous firmware')
    parser.add_argument('--tokens', type=int, default=2)
    parser.add_argument('--ram', type=int, default=int((Path(__file__).resolve().parents[1] / 'checks/ram.mib').read_text()))
    args = parser.parse_args()
    args.directory.mkdir(parents=True, exist_ok=True)
    order = ['previous','candidate']
    if args.reverse:
        order.reverse()
    results = {tag:run(getattr(args,tag), args, tag) for tag in order}
    candidate = results['candidate']
    if results['previous'] != candidate:
        raise ValueError('model identity, prediction digest or output bytes changed')
    print('Matched', len(candidate[2]), 'successive score vectors and emitted bytes')
