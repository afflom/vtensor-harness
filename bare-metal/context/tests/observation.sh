#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export PRISM_SUMMARY="$work/fold.rs"
sed -n '/^pub fn observation_extent(/,$p' .local/system/frontier.rs > "$PRISM_SUMMARY"
sed '/^\[profile.release\]/,$d' Cargo.toml > "$work/Cargo.toml"
printf '[[bin]]\nname="observe"\npath="%s/tests/ordered-summary.rs"\n[workspace]\n' "$PWD" >> "$work/Cargo.toml"
cp Cargo.lock "$work/"
cargo run --quiet --frozen --manifest-path "$work/Cargo.toml" --bin observe
