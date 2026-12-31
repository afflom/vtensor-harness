#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
node tests/frontier.mjs "$tmp/sample.rs"
rustc --edition=2021 -Coverflow-checks=yes "$tmp/sample.rs" -o "$tmp/sample"
"$tmp/sample"
# Isolate the original observation loop for its independent primitive sinks.
export SUFFIX_METHODS="$tmp/suffix.rs"
sed '/^    pub fn complete(/,$d' .local/system/frontier.rs > "$SUFFIX_METHODS"
echo '}' >> "$SUFFIX_METHODS"
rustc --edition=2021 --test -Coverflow-checks=yes tests/frontier.rs -o "$tmp/check"
"$tmp/check"

# Exercise all methods with the actual path store, recording policy and
# generated restoration loop. The test supplies just numerical state effects.
export RESTORE_METHOD="$tmp/restore.rs" RECORD_METHODS="$tmp/record.rs"
{
    echo 'impl Sequence {'
    sed -n '/^    fn restore_path(/,/^}/p' .local/system/machine.rs
} > "$RESTORE_METHOD"
sed -n '/^struct Recording/,$p' src/transition.rs > "$RECORD_METHODS"
rustc --edition=2021 --test -Coverflow-checks=yes tests/branches.rs -o "$tmp/branches"
"$tmp/branches"
