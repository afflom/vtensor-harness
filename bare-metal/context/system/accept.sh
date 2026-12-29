#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
dest="$(realpath "$1")"
ram="$(cat checks/ram.mib)"
python3 -B tests/admission.py "$dest" > checks/admission.log
python3 -B "$dest/prism-board-chat.pyz" --ram "$ram" --trace /new /quit >checks/boot.out 2>checks/boot.log
grep -q '^DONE requests 0 state Cold' checks/boot.log
context="$(python3 -B -c 'import json;print(json.load(open("checkpoint.json"))["context"])')"
if python3 -B "$dest/prism-board-chat.pyz" --ram "$ram" --trace --tokens "$context" hi /new /quit >checks/board-refuse.out 2>checks/board-refuse.log; then
    echo 'Oversized generation accepted' >&2
    exit 1
fi
grep -q '^REJECT generation request outside model context' checks/board-refuse.log
grep -q '^DONE requests 1 state Cold' checks/board-refuse.log
"$dest/prism-chat" --ram "$ram" --trace <checks/turns.txt >checks/answers.txt 2>checks/live.log
python3 -B tests/exchange.py >checks/exchange.json
bash tests/context.sh
python3 -B "$dest/prism-board-chat.pyz" --ram "$ram" --trace --session target/prefix.ctx /new /quit >checks/save.out 2>checks/save.log
python3 -B "$dest/prism-board-chat.pyz" --ram "$ram" --trace --session target/prefix.ctx /quit >checks/resume.out 2>checks/resume.log
python3 -B tests/checkpoint.py target/prefix.ctx >checks/checkpoint.log
bash tests/reject.sh "$dest/prism-board-chat.pyz" target/prefix.ctx
head -1 checks/turns.txt | "$dest/prism-chat" --ram "$(cat checks/split.mib)" --trace --tokens 1 >checks/split.out 2>checks/split.log
python3 -B "$dest/prism-board-chat.pyz" --ram "$ram" --raw --tokens 1 --trace "$(python3 -B -c 'import json; print(json.load(open("checks/hi.json"))["prompt"])')" /quit >checks/board-infer.out 2>checks/board-infer.log
python3 -B tests/verify.py >checks/verification.json
