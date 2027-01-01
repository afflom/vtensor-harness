#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
test -s "$1/.local/build/index.json"
# Inherit all public inputs, team, suspension and proof checks. Change
# the upgrade parent and record the exact newly measured comparison.
recipe=tools/borrow/qualify.sh
grep -Fqx 'node tools/borrow/upgrade.mjs "$tree" "$prior" > "$out/upgrade.json"' "$recipe"
grep -Fqx 'node tools/borrow/verify.mjs "$out" issue "$tree/.local/prism"' "$recipe"
bash -c "$(sed -e 's|tools/borrow/upgrade.mjs|tools/scope/upgrade.mjs|' \
    -e '/^node tools\/borrow\/verify.mjs/i cp "$tree/.local/build/index.json" "$out/index.json"' \
    -e 's|tools/borrow/verify.mjs|tools/scope/verify.mjs|' "$recipe")" "$recipe" "$@"
