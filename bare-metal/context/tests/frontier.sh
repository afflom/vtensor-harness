#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
node tests/frontier.mjs "$tmp/sample.rs"
rustc --edition=2021 -Coverflow-checks=yes "$tmp/sample.rs" -o "$tmp/sample"
"$tmp/sample"
rustc --edition=2021 --test -Coverflow-checks=yes tests/frontier.rs -o "$tmp/check"
"$tmp/check"
