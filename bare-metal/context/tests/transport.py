"""Compile the alternate serializations against the same independent bus."""
from pathlib import Path
import json
import subprocess
from tempfile import TemporaryDirectory

oracle=Path('tests/device.rs').read_text()
include='include!("../.local/system/device.rs");'
assert oracle.count(include)==1
bodies=subprocess.check_output(['node','tests/transport.mjs','--variants'],text=True)
programs=[json.loads(line) for line in bodies.splitlines()]
assert len(set(programs))==len(programs)>1
with TemporaryDirectory() as tmp:
    binary=Path(tmp)/'device'
    for program in programs:
        subprocess.run(['rustc','--edition=2021','--test','-','-o',binary],
            input=oracle.replace(include,program),text=True,check=True)
        subprocess.run([binary],stdout=subprocess.PIPE,check=True)
print('Executed register and DMA oracle on',len(programs),'independent emission orders')
