#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -B - "$1" "$2" "${3:-checks/corrupt.log}" <<'PY'
from pathlib import Path
import hashlib,sys,tempfile,subprocess
with tempfile.TemporaryDirectory() as tmp:
    damaged=Path(tmp)/'corrupt.ctx'
    data=bytearray(Path(sys.argv[2]).read_bytes())
    data[0]^=1
    damaged.write_bytes(data)
    test=subprocess.run([sys.executable,'-B',sys.argv[1],'--trace','--ram',Path('checks/ram.mib').read_text().strip(),'--session',damaged,'/quit'],capture_output=True,text=True)
    Path(sys.argv[3]).write_text(test.stderr)
    if not test.returncode or 'context identity mismatch' not in test.stderr or 'READY Ready' in test.stderr or damaged.read_bytes()!=data:
        raise RuntimeError(test.stderr)
    print('Corrupt first layer extent refused before Ready. Original file preserved.')
PY
