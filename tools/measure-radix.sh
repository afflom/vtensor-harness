#!/usr/bin/env bash
# Keep the comparison procedure fixed. Advance the reference to the
# previously measured packed provider, then run in both orders.
set -euo pipefail
cd "$(dirname "$0")/.."
node --input-type=module - "$@" <<'VERIFY'
import {readFileSync} from 'node:fs';
import {kappa} from './node_modules/prism-code/src/blake3.mjs';
import p from './prism/packed-comparison.json' with {type:'json'};
import assert from 'node:assert/strict';
assert.equal(kappa(readFileSync(process.argv[2])),
  p.trials.find(t=>t.series==='residency' && t.arm==='packed').backend);
assert.equal(kappa(readFileSync('tools/measure-packed.mjs')),p.sources['tools/measure-packed.mjs']);
VERIFY
sed -e '/^assert.equal(digest(base),/d' -e "s/'packed'/'radix'/g" \
    -e "/^import /s@from '\\.\\./@from './@g" \
    tools/measure-packed.mjs | node --input-type=module - "$@"
