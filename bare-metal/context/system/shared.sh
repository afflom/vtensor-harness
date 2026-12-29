#!/bin/bash
# Run after system/accept.sh. The archived raw control uses the previous serial firmware.
set -euo pipefail
cd "$(dirname "$0")/.."
dest="$(realpath "$1")"
run=checks/shared
for name in answers.txt live.log checkpoint.log save.log resume.log corrupt.log admission.log; do
    cp "checks/$name" "$run/$name"
done
first=$(python3 -B -c 'import os;print(min(os.sched_getaffinity(0)))')
budget=$(python3 -B -c 'import json;print(json.load(open("checkpoint.json"))["context"])')
if taskset -c "$first" python3 -B "$dest/prism-board-chat.pyz" --trace --ram "$(cat checks/ram.mib)" --tokens "$budget" hi /quit >"$run/serial.out" 2>"$run/serial.log";then
    echo 'unexpected serial admission' >&2
    exit 1
fi
if ! grep -q '^TEAM cpus 1 ' "$run/save.log"; then
    sha256sum target/prefix.ctx >target/width.sha
    if taskset -c "$first" python3 -B "$dest/prism-board-chat.pyz" --trace --ram "$(cat checks/ram.mib)" --session target/prefix.ctx /quit >"$run/width.out" 2>"$run/width.log";then
        echo 'unexpected cross-width admission' >&2
        exit 1
    fi
    sha256sum --quiet -c target/width.sha
fi
python3 -B tests/extent.py "$dest" > "$run/extent.log"
python3 -B tests/run.py "$dest/prism.img" > "$run/contract.log"
python3 -B "$dest/prism-board-chat.pyz" --ram "$(cat checks/ram.mib)" --raw --tokens 1 --trace "$(cat "$run/raw.txt")" /quit >"$run/vm.out" 2>"$run/vm.log"
prompt="$(cat "$run/raw.txt")"
python3 -B "$dest/prism-board-chat.pyz" --ram "$(cat checks/ram.mib)" --raw --tokens 1 --trace "$prompt" "$prompt" /quit >"$run/session.out" 2>"$run/session.log"
python3 -B tests/sharing.py > "$run/results.json"
