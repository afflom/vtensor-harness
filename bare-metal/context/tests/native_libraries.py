"""Resolve exactly the rlibs Cargo admits for the locked native build."""
import json
import os
from pathlib import Path
import subprocess
import sys


def libraries(*names):
    root = Path(__file__).resolve().parents[1]
    target = root/'target'
    data = subprocess.check_output(
        ['cargo','build','--frozen','--release','--lib','--target-dir',target,'--message-format=json'],
        cwd=root, env=dict(os.environ,RUSTFLAGS='-Ctarget-cpu=native'))
    records = [json.loads(line) for line in data.splitlines()]
    flags = ['-L','dependency='+str(target/'release/deps')]
    for name in names:
        lib, = [path for r in records if r['reason']=='compiler-artifact'
                and r['target']['name']==name for path in r['filenames'] if path.endswith('.rlib')]
        flags.extend(['--extern',name+'='+lib])
    return flags


if __name__=='__main__':
    print(*libraries(*sys.argv[1:]),sep='\n')
