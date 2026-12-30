"""A damaged deferred extent must fail on use, before publishing a successor."""
from pathlib import Path
import subprocess
import sys
import tempfile

from checkpoint import check,root

launcher,path,log=map(Path,sys.argv[1:])
address=check(path)[0]
with tempfile.TemporaryDirectory() as directory:
    target=Path(directory)/'damaged.ctx'
    damaged=bytearray(path.read_bytes())
    damaged[address]^=1
    target.write_bytes(damaged)
    command=[sys.executable,str(launcher),'--trace','--ram',(root/'checks/ram.mib').read_text().strip(),
             '--session',str(target),'--tokens','1','hi','/quit']
    test=subprocess.run(command,capture_output=True,text=True)
    steps=test.stderr.splitlines()
    fail=next((i for i,line in enumerate(steps) if line.startswith('FAIL ')),None)
    if (not test.returncode or fail is None or 'context identity mismatch' not in steps[fail]
            or 'READY Ready' not in steps[:fail] or not any(s.startswith('TURN ') for s in steps[:fail])
            or any(s.startswith(('prediction ','CHECKPOINT ')) for s in steps)
            or test.stdout or target.read_bytes()!=damaged):
        raise RuntimeError(test.stderr)
    log.write_text('\n'.join(steps[:fail+1])+'\n')
    print('Rejected corrupted deferred KV at first demand. No output or session update.')
