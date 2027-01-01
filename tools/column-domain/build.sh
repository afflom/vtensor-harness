#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
script=tools/quotient/build.sh
bash -c "$(sed 's@tools/quotient/lower.mjs@tools/column-domain/lower.mjs@;s/>quotient.json/>projection.json/' "$script")" "$script" "$@"
