#!/usr/bin/env bash
# The caller supplies the isolated tree reconstructed by linear-use/build.sh.
set -euo pipefail
cd "$(dirname "$0")/../.."
node tools/reader-join/admit.mjs
work=$(realpath "${2:?scratch directory}")
source=$(realpath "${1:?prepared Wllama source}")
root=$work/wasm
image=esm/wasm/wllama.wasm
cpu=llama.cpp/ggml/src/ggml-cpu
file="$root/$cpu/ggml-cpu.c"
test "$root" != "$source" && test -f "$file" && test ! -L "$file" || exit 1
test ! -e "$root/incidence.c" && test ! -e "$work/candidate" || exit 1
cmp "$work/control/$image" "$root/$image"
mv "$file" "$root/incidence.c"
node tools/reader-join/lower.mjs "$root/incidence.c" "$file" >"$work/results/publication.json"
# Use the same toolchain, flags, archive and path mapping as the reference.
recipe=tools/quotient/build.sh
(
  cd "$root"
  repo=$(realpath "$OLDPWD")
  cp "$image" released.wasm
  source <(sed -n '/^prefix=/,/^)/p' "$repo/$recipe" | sed 's/incumbent.wasm/released.wasm/')
  (cd build && bash CMakeFiles/wllama.dir/link.txt)
  node scripts/pack_wasm.js build/wllama.wasm "$image"
)
cp -a "$work/control" "$work/candidate"
cp "$root/$image" "$work/candidate/$image"
node --input-type=module - "$work" "$image" <<'JS'
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import prior from './prism/linear-use/lifecycle.json' with {type:'json'};
const [work,image]=process.argv.slice(2);
const digest=arm=>createHash('sha256').update(readFileSync(work+'/'+arm+'/'+image)).digest('hex');
const wasm=digest('candidate');
assert.equal(digest('control'),prior.wasmSha256);
assert.notEqual(wasm,prior.wasmSha256);
writeFileSync(work+'/results/owner.json',JSON.stringify({worker:prior.worker,wasm},null,2)+'\n',{flag:'wx'});
JS
