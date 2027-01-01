#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
script=tools/grid-index/confirm.sh
bash -c "$(sed 's@tools/grid-index/confirm.mjs@tools/column-domain/verify.mjs@;s/verify.mjs "\$out"$/verify.mjs "$out" seal/' "$script")" "$script" "$@"
