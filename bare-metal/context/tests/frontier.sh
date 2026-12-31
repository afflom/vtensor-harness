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

export BRANCH_METHODS="$tmp/branches.rs"
sed '/^    fn predict(/,$d' .local/system/frontier.rs > "$BRANCH_METHODS"
echo '}' >> "$BRANCH_METHODS"
# Exercise request methods with the actual path store, recording policy and
# generated restoration loop. The test supplies just numerical state effects.
export RESTORE_METHOD="$tmp/restore.rs" RECORD_METHODS="$tmp/record.rs"
{
    echo 'impl Sequence {'
    sed -n '/^    fn restore_path(/,/^}/p' .local/system/machine.rs
} > "$RESTORE_METHOD"
sed -n '/^struct Recording/,$p' src/transition.rs > "$RECORD_METHODS"
rustc --edition=2021 --test -Coverflow-checks=yes tests/branches.rs -o "$tmp/branches"
"$tmp/branches"

# Run the actual reduction, lifecycle and digest implementation against an
# identity matrix using the production resolver. Extract the linked method
# without pulling the unrelated physical IO implementation into the fixture.
export RESOLVE_METHOD="$tmp/resolve.rs"
{
    echo "impl Frontier<'_> {"
    sed -n '/^    fn resolve<T: /,/^    }$/p' src/products.rs
    echo '}'
} > "$RESOLVE_METHOD"
export OBSERVE_METHOD="$tmp/predict.rs"
{
    echo 'impl Sequence {'
    sed -n '/^    fn predict(/,$p' .local/system/frontier.rs
} > "$OBSERVE_METHOD"
sed '/^\[profile.release\]/,$d' Cargo.toml > "$tmp/Cargo.toml"
printf '[lib]\npath="%s/tests/readout.rs"\n[workspace]\n' "$PWD" >> "$tmp/Cargo.toml"
cp Cargo.lock "$tmp/"
cargo test --quiet --frozen --manifest-path "$tmp/Cargo.toml" --lib
