"""Boot distinct persistent sessions in one directory with overlapping ownership."""
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

root=Path(__file__).resolve().parents[1]
launcher=Path(sys.argv[1]).resolve()
ram=(root/'checks/ram.mib').read_text().strip()


def command(session):
    return [sys.executable,str(launcher),'--trace','--ram',ram,'--session',str(session)]


def evidence(lines):
    def one(pattern):
        item,=re.findall('^'+pattern,lines,re.M)
        return item
    if 'DONE requests 0 state Cold' not in lines or 'FAIL ' in lines:
        raise ValueError('failed settlement')
    return dict(firmware=one(r'firmware (\w+)'),decoder=one(r'DECODER (\S+)'),
                contract=one(r'CONTRACT (\w+)'),position=int(one(r'PREFIX (\d+) positions')),
                checkpoint=one(r'CHECKPOINT (.+)'),physical=one(r'PHYSICAL (.+)'))


with tempfile.TemporaryDirectory() as d:
    parent=Path(d)
    left=parent/'one'
    right=parent/'two'
    with subprocess.Popen(command(left),stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,
                          stderr=subprocess.PIPE,text=True) as first:
        prefix=''
        try:
            for line in first.stderr:
                prefix+=line
                if line.strip()=='READY Ready':
                    break
            else:
                raise RuntimeError(prefix)
            other=subprocess.run(command(right)+['/quit'],capture_output=True,text=True,check=True)
            if not right.is_file() or left.exists() or first.poll() is not None:
                raise RuntimeError('no overlap')
            duplicate=subprocess.run(command(left)+['/quit'],capture_output=True,text=True)
            if (not duplicate.returncode or 'BlockingIOError' not in duplicate.stderr
                    or 'READY Ready' in duplicate.stderr or first.poll() is not None):
                raise RuntimeError('missing exclusive ownership')
        finally:
            _,tail=first.communicate('/quit\n')
    original=evidence(prefix+tail)
    if (first.returncode or original!=evidence(other.stderr) or set(parent.iterdir())!={left,right}):
        raise RuntimeError('unequal results or leaked resources')
    print(json.dumps(dict(**original,overlap=True,duplicateRefused=True),indent=2))
