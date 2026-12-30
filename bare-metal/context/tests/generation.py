"""Compare every full score vector for detached generation and the first missing child."""
from pathlib import Path
import argparse
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]


def requests(log, budget):
    text = log.read_text()
    if 'state Cold' not in text or 'FAIL' in text or 'REJECT' in text:
        raise ValueError('generation did not settle')
    turns = re.split(r'^CONTINUATION reused ', text, flags=re.M)[1:]
    scores = [re.findall(r'^prediction (.*)$', turn, re.M) for turn in turns]
    if any(len(group) != budget for group in scores):
        raise ValueError('missing score evidence')
    return turns, scores


def validate(directory):
    turns, scores = requests(directory/'multi.log', 3)
    if len(scores) != 5 or scores[0] != scores[2] or scores[2] != scores[3] or scores[1] != scores[4]:
        raise ValueError('score digest differs on a revisited branch')
    if ('READOUT resolved 3' not in turns[2] or 'frontier ' in turns[2]
            or 'reconstructed 0 detached true' not in turns[2]):
        raise ValueError('re-evaluated a confirmed transition')
    turns, scores = requests(directory/'partial.log', 2)
    if len(scores) != 3 or scores[1] != scores[2] or scores[0][-1] != scores[1][0]:
        raise ValueError('fresh continuation differs after a readout hit')
    intervals = re.findall(r'^frontier (\d+)\.\.(\d+)', turns[1], re.M)
    if ('READOUT resolved 1' not in turns[1] or len(intervals) != 1
            or int(intervals[0][1]) - int(intervals[0][0]) != 1):
        raise ValueError('expected one confirmed readout and one new position')
    print('Matched three-step branch generations and two-step partial continuations.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('--check-only', action='store_true')
    args = parser.parse_args()
    if not args.check_only:
        prompt = (ROOT/'checks/shared/raw.txt').read_text().strip()
        extended = prompt + (ROOT/'checks/shared/vm.out').read_text().rstrip('\n')
        for name, budget, lines in [
            ('multi', 3, [prompt, 'hi?', prompt, '/new', prompt, '/new', 'hi?']),
            ('partial', 2, [prompt, extended, '/new', extended])
        ]:
            cmd = [args.directory/'prism-chat', '--trace', '--ram',
                   (ROOT/'checks/ram.mib').read_text().strip(), '--raw', '--tokens', str(budget)]
            with (args.directory/(name+'.log')).open('xb') as log, (args.directory/(name+'.out')).open('xb') as out:
                subprocess.run(cmd, input=('\n'.join(lines)+'\n/quit\n').encode(), stdout=out,
                               stderr=log, check=True)
    validate(args.directory)
