#!/usr/bin/env bash
# Lift the complete preceding qualification, changing both sides of
# each comparison at exactly the previous program boundary.
set -euo pipefail
cd "$(dirname "$0")/../.."
d=$(node -p 'require("./prism/trunk.json").parameters.d')
sizes=("$d" "$((d+1))")
if ((d>1)); then sizes=("$((d-1))" "${sizes[@]}"); fi
check=$(mktemp)
trap 'rm -f -- "$check"' EXIT
node --input-type=module - "$check" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const prior=readFileSync('tools/lanes/check.sh','utf8');
let seen=[];
const script=prior.replace(/^cd .*$/m,'').replace(/^node native\/lanes\/lower.mjs .*lanes-(linux|browser).*$/gm,(line,host)=>{
  seen.push(host);
  return [line,'cp "$dir/source/"*.rs "$dir/control/"',
    'node native/subwords/lower.mjs "$dir/source" "$dir/subwords-'+host+'.json" "$dir/lanes-'+host+'.json"'].join('\n');
}).replace("+'/lanes-'","+'/subwords-'");
assert.deepEqual(seen,['linux','browser']);
writeFileSync(process.argv[2],script);
JS
(
  source "$check" "${sizes[@]}"
  cp tools/subwords/edges.rs "$dir/"
  export PRODUCT_SPAN=$(node -p "require('$dir/subwords-linux.json').layout.terms")
  export PRODUCT_CELLS=$(node -p "require('$dir/subwords-linux.json').layout.cells")
  rustc --edition 2021 -O -Coverflow-checks=yes "$dir/edges.rs" -o "$dir/edges"
  rustc --edition 2021 -O -Coverflow-checks=yes --target wasm32-unknown-unknown --crate-type cdylib -Ctarget-feature=+simd128 "$dir/edges.rs" -o "$dir/edges.wasm"
  node --input-type=module - "$dir/edges.wasm" "$("$dir/edges")" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {instance}=await WebAssembly.instantiate(readFileSync(process.argv[2]));
const edges=instance.exports.edges();
assert(edges>0);
assert.equal(edges,Number(process.argv[3]));
console.log(JSON.stringify({edges}));
JS
) | awk '/^\{"linux":/ {proof=$0;next} {print} END{if(!proof)exit 1;print proof}'
