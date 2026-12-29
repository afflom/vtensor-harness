#!/bin/bash
# Bind the native prefix compiler to the chosen sealed disk in a private
# build tree. Keep tracked sources and the measured guest identity unchanged.
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONDONTWRITEBYTECODE=1
dest=$(realpath "${1:?supply the directory containing prism.img}")
disk="$dest/prism.img"
stamp=$(python3 - "$disk" <<'PY'
from pathlib import Path
import sys
sys.path.insert(0, 'system')
from media import admitted
with admitted(Path(sys.argv[1])) as volume:
    print(volume.stamp)
PY
)
job=$(mktemp -d .local-prefix-XXXXXXXX)
trap 'rm -rf -- "$job"' EXIT
cp -r Cargo.toml Cargo.lock src system index.py inputs.py checkpoint.json "$job/"
mkdir "$job/checks"
cp checks/{generated,pages}.json "$job/checks/"
printf '%s\n' "$stamp" >"$job/checks/volume.sha256"
ln -s "$PWD/.local" "$job/.local"
(
    cd "$job"
    python3 system/template.py "$disk"
    bash system/prefix.sh "$disk" "$(cat ../checks/ram.mib)"
)
cmp src/origin.rs .local/prefix.rs
python3 system/upgrade.py "$disk" "$dest/prism-board-chat.pyz"
