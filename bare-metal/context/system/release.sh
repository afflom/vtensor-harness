#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONDONTWRITEBYTECODE=1
bash system/laws.sh
dest="$(realpath "$1")"
cp .local/prefix.rs src/origin.rs
bash system/direct.sh >checks/direct-final.log 2>&1 || { tail -45 checks/direct-final.log;exit 1; }
cp target/release/prism-chat "$dest/prism-chat"
cp .local/prefix.bin "$dest/prism-prefix.bin"
echo Direct
bash system/build.sh >checks/board-final.log 2>&1 || { tail -45 checks/board-final.log;exit 1; }
python3 -B system/upgrade.py "$dest/prism.img" "$dest/prism-board-chat.pyz"
bash system/accept.sh "$dest"
bash system/shared.sh "$dest"
python3 -B system/report.py
