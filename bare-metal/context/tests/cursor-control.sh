#!/bin/bash
# Rebuild an earlier provider from an immutable revision and compare observations
# under the same boot grant. Only test drivers cross the source boundary.
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONDONTWRITEBYTECODE=1 HARNESS="$(realpath ../..)"
revision=$(git rev-parse --verify --end-of-options "${1:?control revision}^{commit}")
prior=$(realpath "${2:?directory with the archived control receipts}")
next=$(realpath "${3:?directory with the candidate receipts}")
test "$#" -eq 3
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
git -C "$HARNESS" archive "$revision" bare-metal/{inputs,src,context/{checks/{provider.json,generated.json},system,src,examples,tests}} | tar -x -C "$tmp"
control="$tmp/bare-metal/context"
if [[ -d ../.local/sysroot ]]; then
    mkdir -p "$tmp/bare-metal/.local"
    ln -s "$(realpath ../.local/sysroot)" "$tmp/bare-metal/.local/sysroot"
fi
cp tests/{cursor,streaming}.py "$control/tests/"
mkdir "$control/trial"
cp "$prior"/{programs,program-images,diskless}.json "$control/trial/"
(
    cd "$control"
    python3 tests/cursor.py trial --record-control
)
python3 tests/cursor.py "$prior" --control
python3 tests/cursor.py "$next"
PYTHONPATH=tests python3 - "$prior" "$control/trial" "$next" <<'PY'
import json
from pathlib import Path
import sys
from series import cursor_demand

prior,rebuilt,candidate=map(Path,sys.argv[1:])
def observations(folder):
    evidence=json.loads((folder/'cursor-control.json').read_bytes())
    for row in evidence.values():
        del row['trial']['requestNs']
    return evidence

if observations(prior)!=observations(rebuilt):
    raise ValueError('different control image, grant, inputs or outcomes')
if cursor_demand(rebuilt,'cursor-control.json')!=cursor_demand(candidate,'cursor.json'):
    raise ValueError('different candidate grant or demands')
print('Reproduced archived refusals and matched every candidate input and launch')
PY
