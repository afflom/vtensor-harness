#!/usr/bin/env bash
# Keep the pinned arithmetic module byte-for-byte intact and attach a
# child module in the build tree. It may use the internal rounded root.
set -euo pipefail
cd "$(dirname "$0")/.."
dest=$(realpath "${1:?isolated build directory}")
test "$dest" != "$(realpath prism/products)"
mkdir -p "$dest"
node --input-type=module - <<'NODE'
import {readFileSync} from 'node:fs';
import {recurrence} from './src/prism/activation-graph.mjs';
import {lowerRecurrence} from './tools/derive-recurrence.mjs';
import assert from 'node:assert/strict';
assert.equal(lowerRecurrence(recurrence),readFileSync('prism/products/recurrence.rs','utf8'));
NODE
cp prism/products/{ops.rs,exponential.rs,recurrence.rs} "$dest/"
printf '\n#[path="recurrence.rs"]\npub mod derived;\n' >>"$dest/ops.rs"
