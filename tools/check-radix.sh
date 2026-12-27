#!/usr/bin/env bash
# Compare three independently staged implementations. Keep the baseline
# SIMD modification in the reference as used by the native host.
set -euo pipefail
cd "$(dirname "$0")/.."
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
cp prism/products/{ops,radix,exponential}.rs tools/check-radix.rs "$dir/"
sed -n '/^--- .*ops.rs/,$p' native/projection.patch |
  patch --quiet --batch --fuzz=0 -o "$dir/projected.rs" "$dir/ops.rs"
sed '/^--- a\/runner.rs/,$d' tools/radix.patch |
  patch --quiet --batch --fuzz=0 -o "$dir/revised.rs" "$dir/projected.rs"
rustc --edition 2021 -O -C overflow-checks=yes "$dir/check-radix.rs" -o "$dir/check"
rustc --edition 2021 --test prism/products/service.rs -o "$dir/service"
"$dir/service" >&2
"$dir/check"
