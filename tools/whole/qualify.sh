#!/usr/bin/env bash
# Build the single application, verify both representations, then measure
# complete UI launches independently from the diagnostic worker.
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama tree}")
image=$(realpath "${2:?offline bundle}")
sources=$(realpath "${3:?original shard folder}")
dir=$(realpath "${4:?empty work directory}")
test -z "$(ls -A "$dir")"
bash tools/whole/build.sh "$upstream" "$dir"
out=$dir/results
node tools/image/check-bundle.mjs "$image" > "$dir/transfer.json"
node --input-type=module - "$dir/transfer.json" <<'JS'
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import delivery from './prism/rounded/delivery.json' with {type:'json'};
assert.deepEqual(JSON.parse(readFileSync(process.argv[2])),delivery);
JS
node tools/whole/verify-source.mjs "$sources" > "$out/verified.json"
node tools/whole/verify.mjs "$out" commit
bash tools/whole/run.sh "$dir" "$image/model" "$sources"
node tools/whole/verify.mjs "$out" issue
bash tools/whole/measure.sh "$dir" "$sources"
