#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
mkdir "$dir/source"
cp prism/products/{ops,radix,exponential}.rs tools/check-radix.rs tools/equations/views.rs "$dir/"
cp prism/products/{radix,exponential}.rs "$dir/source"
sed -n '/^--- .*ops.rs/,$p' native/projection.patch |
  patch --quiet --batch --fuzz=0 -o "$dir/projected.rs" "$dir/ops.rs"
sed '/^--- a\/runner.rs/,$d' tools/radix.patch |
  patch --quiet --batch --fuzz=0 -o "$dir/source/ops.rs" "$dir/projected.rs"
cp "$dir/source/ops.rs" "$dir/baseline.rs"
node native/equations/lower.mjs "$dir/source" "$dir/linux.json" linux
cp "$dir/source/ops.rs" "$dir/revised.rs"
for test in check-radix views; do
  rustc --edition 2021 -O -A unused_parens -C overflow-checks=yes "$dir/$test.rs" -o "$dir/$test"
  "$dir/$test"
done
sed -n '/^--- trial\/activations\/src\/ops.rs/,/^--- trial\/llama.cpp/{ /^--- trial\/llama.cpp/!p; }' tools/browser-factors.patch |
  patch --quiet --batch --fuzz=0 -o "$dir/source/ops.rs" "$dir/ops.rs"
node native/equations/lower.mjs "$dir/source" "$dir/browser.json" browser
# Compare every byte of the generated functions and ABI guards.
diff -u <(sed -n '/^pub fn rms(/,$p' "$dir/revised.rs") <(sed -n '/^pub fn rms(/,$p' "$dir/source/ops.rs")
node --input-type=module - "$dir" <<'JS'
import {readFileSync} from 'node:fs';
const read=name=>JSON.parse(readFileSync(process.argv[2]+'/'+name+'.json'));
console.log(JSON.stringify({linux:read('linux'),browser:read('browser')}));
JS
