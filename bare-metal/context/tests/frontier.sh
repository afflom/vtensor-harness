#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export GROWTH="$tmp/growth.rs"
sed -n '/^struct Growth {/,/^\/\/ Stage missing backing/p' src/context.rs > "$GROWTH"
rustc --edition=2021 --test -O -Dwarnings -Coverflow-checks=yes tests/grants.rs -o "$tmp/grants"
"$tmp/grants"
node tests/frontier.mjs "$tmp/sample.rs" "$tmp/identity.rs"
node tests/resolution.mjs "$tmp/integral.rs"
node tests/ratio.mjs "$tmp"
rustc --edition=2021 -Coverflow-checks=yes "$tmp/fraction.rs" -o "$tmp/fraction"
"$tmp/fraction" < "$tmp/fractions.txt"
echo "Matched $(wc -l < "$tmp/fractions.txt") full-width comparisons against arbitrary-precision cross products"
echo 'Archived settlement'
rustc --edition=2021 -O -Coverflow-checks=yes --cfg archived tests/settlement.rs -o "$tmp/control"
"$tmp/control"
bash tests/cut.sh
echo 'Current settlement'
rustc --edition=2021 -O -Coverflow-checks=yes tests/settlement.rs -o "$tmp/settlement"
"$tmp/settlement"
export TIMELINE="$tmp/timeline.rs"
node tests/ancestry.mjs "$TIMELINE"
rustc --edition=2021 -O --test -Coverflow-checks=yes tests/causal.rs -o "$tmp/causal"
"$tmp/causal"
node tests/backing.mjs "$tmp/events.rs"
EVENT_LEDGER="$tmp/events.rs" rustc --edition=2021 -Coverflow-checks=yes tests/history_events.rs -o "$tmp/events"
"$tmp/events"
rustc --edition=2021 -Coverflow-checks=yes "$tmp/integral.rs" -o "$tmp/integral"
"$tmp/integral"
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

# Exercise the complete product resolution module and generated
# observation with identity coefficients and the production store.
export OBSERVE_METHOD="$tmp/predict.rs"
{
    echo 'impl Sequence {'
    sed -n '/^    fn predict(/,$p' "$tmp/identity.rs"
} > "$OBSERVE_METHOD"
sed '/^\[profile.release\]/,$d' Cargo.toml > "$tmp/Cargo.toml"
printf '[lib]\npath="%s/tests/readout.rs"\n[workspace]\n' "$PWD" >> "$tmp/Cargo.toml"
cp Cargo.lock "$tmp/"
cargo test --quiet --frozen --manifest-path "$tmp/Cargo.toml" --lib
bash tests/observation.sh
