#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
cp prism/products/{disclosed.rs,rows.rs,consequence.rs,grid.bin,symbols.rs,packed.rs} "$d/"
printf '\npub mod packed;\n' >> "$d/disclosed.rs"
printf '\n' >> "$d/symbols.rs"
cat tools/prove-ranks.rs >> "$d/symbols.rs"
rustc --edition=2021 --test "$d/disclosed.rs" -o "$d/domain"
result=$("$d/domain" --exact symbols::signed_rank_commutes_with_dot --nocapture)
printf '%s\n' "$result"
grep -Fxq "test symbols::signed_rank_commutes_with_dot ... ok" <<< "$result"
