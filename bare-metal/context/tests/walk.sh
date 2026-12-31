#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
node tests/walk.mjs "$tmp/scan.rs"
rustc --edition=2021 "$tmp/scan.rs" -o "$tmp/scan"
"$tmp/scan"
export ORDERED_WALK="$tmp/traversal.rs"
for stages in '(0,false,true)' '(0,true,false)' '(0,false,false),(1,true,true),(2,true,false)'; do
    {
        echo "const STAGES:&[(usize,bool,bool)]=&[$stages];"
        sed '/^enum Change /,$d' .local/system/machine.rs
    } > "$ORDERED_WALK"
    rustc --edition=2021 -Coverflow-checks=yes --test tests/walk.rs -o "$tmp/run"
    "$tmp/run"
done
