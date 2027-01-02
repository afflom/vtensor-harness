#!/usr/bin/env bash
# Prepare both host bindings from the same pinned browser release.
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty workspace}")
out=$work/results
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$source" "$work"
node tools/pins/package.mjs "$work/control"
cp -a "$work/control" "$work/candidate"
node tools/cover/layout.mjs "$work/control" "$out/layout.json"
node tools/cover/compile.mjs "$out/layout.json" "$out/cover.json"
node --input-type=module - "$work" <<'JS'
import {stage} from './tools/cover/site.mjs';
import {writeRecord} from './tools/qualify-flows.mjs';
const root=process.argv[2],dir=root+'/results';
writeRecord(dir+'/binding.json',stage(root+'/candidate',dir));
JS
