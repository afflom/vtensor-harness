#!/usr/bin/env bash
# Recreate the current browser from its admitted ancestor. The source
# build consumes the ancestor, while the host uses the published image.
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty scratch}")
image=esm/wasm/wllama.wasm
stage=tools/quotient/qualify.sh
bash -c "$(sed '/^cmp /,$d' "$stage")" "$stage" "$upstream" "$work"
node --input-type=module - "$work/control/$image" "$work/wasm/$image" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {arithmetic} from './tools/interleave/history.mjs';
import current from './prism/linear-use/lineage.json' with {type:'json'};
import {edge} from './tools/linear-use/lineage.mjs';
assert.deepEqual(current,edge());
const [image,original]=process.argv.slice(2).map(p=>readFileSync(p));
assert.deepEqual(arithmetic(image,current.previous),original);
JS
node tools/frontier/verify.mjs "$work/results" compile
bash tools/linear-use/build.sh "$upstream" "$work"
cmp "$work/control/$image" "$work/wasm/$image"
cmp prism/linear-use/projection.json "$work/wasm/projection.json"
sha256sum "$work/control/$image" "$work/wasm/$image"
