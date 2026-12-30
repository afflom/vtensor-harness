"""Exercise generated continuations on one full AArch64 board."""
from pathlib import Path
import sys
import contextlib
import io
import re
import zipfile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root/'system'))
from boot import serve

directory = Path(sys.argv[1]).resolve()
prompt = (root/'checks/shared/raw.txt').read_bytes().rstrip(b'\n')
ram = int((root/'checks/ram.mib').read_text())
with zipfile.ZipFile(directory/'prism-board-chat.pyz') as z:
    stamp = z.read('identity').decode().strip()
    firmware = z.read('firmware'), z.read('firmware.sha256').decode()
requests = [(prompt, 2), (prompt, 3), (prompt, 3)]
trace = io.StringIO()
try:
    with contextlib.redirect_stderr(trace):
        if not serve(directory/'prism.img', stamp, ram, requests, firmware, b'', True, None, True):
            raise RuntimeError('continuation refused')
finally:
    sys.stderr.write(trace.getvalue())
turns = re.split(r'^CONTINUATION reused ', trace.getvalue(), flags=re.M)[1:]
scores = [re.findall(r'^prediction (.+)$', t, re.M) for t in turns]
if list(map(len, scores)) != [limit for _,limit in requests]:
    raise ValueError('missing generated scores')
if scores[0] != scores[1][:len(scores[0])] or scores[1] != scores[2]:
    raise ValueError('score vector, token or piece changed')
for turn, resolved in zip(turns, (0, len(scores[0]), len(scores[1])), strict=True):
    if f'READOUT resolved {resolved}\n' not in turn:
        raise ValueError('wrong number of confirmed readouts')
if 'frontier ' in turns[2] or 'WORK rms_hyper_delta [0, 0, 0]' not in turns[2]:
    raise ValueError('fully observed path repeated causal work')
intervals = re.findall(r'^frontier (\d+)\.\.(\d+)', turns[1], re.M)
if len(intervals) != 1 or int(intervals[0][1]) - int(intervals[0][0]) != 1:
    raise ValueError('partial path evaluated more than its outstanding child')
if 'DONE requests 3 state Cold' not in turns[2]:
    raise ValueError('incomplete lifecycle')
print('Matched all score digests across partial and full reuse.', file=sys.stderr)
