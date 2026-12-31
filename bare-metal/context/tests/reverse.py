"""Repeat a completed guest stream in reverse launch order, retaining both measurements."""
from pathlib import Path
import json
import subprocess
import sys
from tempfile import TemporaryDirectory

base=Path(__file__).resolve().parent.parent
previous,candidate,folder=map(lambda x:Path(x).resolve(),sys.argv[1:])


def run(name,*args):
    return subprocess.check_output([sys.executable,'-B',base/'tests'/name,*args],cwd=base)


report=folder/'result.json'
original=report.read_bytes()
if run('qualification.py',folder)!=original:
    raise ValueError('changed forward trial')
trial=json.loads(original)['stream']['candidate']
mib,extra=divmod(trial['privateBytes'],1 << 20)
target=folder/'stream-reverse'
if extra or target.exists():
    raise ValueError('unrepresentable memory grant or existing reverse trial')
with TemporaryDirectory(dir=folder) as temp:
    raw=Path(temp)
    message=run('continuation.py',previous,candidate,raw,(base/'checks/shared/raw.txt').read_text().rstrip('\n'),
                '--reverse','--tokens',str(len(trial['scoreDigests'])),'--ram',str(mib))
    sys.stdout.buffer.write(message)
    run('receipts.py',raw,raw/'records','--stream')
    (raw/'records').rename(target)
    try:
        checked=run('qualification.py',folder)
        (raw/'complete.json').write_bytes(checked)
        (raw/'complete.json').replace(report)
    except BaseException:
        target.rename(raw/'records')
        raise
