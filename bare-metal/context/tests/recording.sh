#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export RECORD_PROJECTION="$tmp/records.rs"
python3 - <<'PY' > "$RECORD_PROJECTION"
from pathlib import Path
platform = Path('.local/system/platform.rs').read_text()
machine = Path('.local/system/machine.rs').read_text()
state = Path('src/transition.rs').read_text()
print('mod platform {')
print(platform[platform.index('const RECORD:'):platform.index('pub fn capacity(')])
print('}')
print(state[state.index('pub struct Step {'):state.index('fn restore_delta(')])
print(state[state.index('fn remember('):state.index('struct Recording')])
print(machine[machine.index('enum Change {'):])
PY
rustc --edition=2021 -O -Coverflow-checks=yes --test tests/recording.rs -o "$tmp/run"
"$tmp/run"
