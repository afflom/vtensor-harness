#!/bin/bash
# The new launcher's directory must be fresh, with only the launcher and its
# sealed disk. Keep session data local. Export only the named fixture traces.
set -euo pipefail
previous="$(realpath "${1:?previous prism-board-chat.pyz}")"
d="$(realpath "${2:?candidate directory}")"
out="${3:?new evidence directory}"
mkdir "$out"
out="$(realpath "$out")"
cd "$(dirname "$0")/.."
export PYTHONDONTWRITEBYTECODE=1
candidate="$d/prism-board-chat.pyz"
session="$d/prefix.ctx"
for name in board pressure previous candidate save resume corrupt; do
    if [[ -e "$d/$name.log" || -e "$d/$name.out" ]]; then
        echo "Use a fresh candidate directory" >&2
        exit 1
    fi
done
if [[ -e "$session" || -L "$session" || -e "$d/reverse" || -L "$d/reverse" ]]; then
    echo "Existing checkpoint" >&2
    exit 1
fi
python3 tests/directory.py image/kernel.elf >"$out/directory.json"
python3 tests/launcher.py "$out" --admit "$candidate"
for name in save resume; do
    args=()
    if [[ $name == save ]]; then args=(/new); fi
    python3 "$candidate" --trace --ram "$(cat checks/ram.mib)" --session "$session" \
        "${args[@]}" /quit >"$d/$name.out" 2>"$d/$name.log"
done
python3 tests/checkpoint.py "$session" "$d/resume.log"
bash tests/reject.sh "$candidate" "$session" "$d/corrupt.log"
python3 tests/deferred.py "$candidate" "$session" "$out/deferred.log"
python3 tests/coexist.py "$candidate" > "$out/coexist.json"
python3 tests/continuity.py "$d"
python3 tests/pressure.py "$d"
python3 tests/continuation.py "$previous" "$candidate" "$d" "$(cat checks/shared/raw.txt)"
python3 tests/continuation.py "$previous" "$candidate" "$d/reverse" "$(cat checks/shared/raw.txt)" --reverse
python3 tests/receipts.py "$d" "$out"
python3 tests/publication_device.py "$out" "$candidate"
python3 tests/qualification.py "$out" >"$out/result.json"
python3 tests/launcher.py "$out" --linked
cp .local/system/{profiles,continuation}.json "$out/"
bash tests/observation.sh > "$out/observation.json"
bash tests/publication.sh > "$out/publication.json"
# The smallest expressible private grant covering observed startup use.
python3 -B tests/grant_receipt.py "$out" "$candidate"
