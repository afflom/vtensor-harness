#!/usr/bin/env bash
# Apply the lifetime specialization before the existing offline Rust link.
set -euo pipefail
cd "$(dirname "$0")/../.."
base=tools/price-scope/build.sh
grep -q '^  sed -n .*tools/quotient/build.sh$' "$base"
bash -c "$(sed '/^  sed -n .*tools\/quotient\/build.sh$/i\  echo '\''node "$repo/tools/linear-use/lower.mjs" "$root"'\''' "$base")" "$base" "$@"
