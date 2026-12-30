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
node --import ./tools/stream/inputs.mjs native/stream/lower.mjs "$dir/source" "$dir/stream-linux.json" "$dir/linux.json"
mkdir "$dir/control"
cp "$dir/source/"*.rs "$dir/control/"
node native/lanes/lower.mjs "$dir/source" "$dir/lanes-linux.json" "$dir/stream-linux.json"
cp "$dir/source/radix.rs" "$dir/"
cp "$dir/source/ops.rs" "$dir/revised.rs"

cp tools/lanes/rejection.rs "$dir/"
rustc --edition 2021 -O -C overflow-checks=yes "$dir/rejection.rs" -o "$dir/rejection"
"$dir/rejection" "$@"
cp tools/stream/trial.rs "$dir/"
rustc --edition 2021 -O -C target-cpu=native "$dir/trial.rs" -o "$dir/trial"
"$dir/trial" "$@"
for test in check-radix views; do
  rustc --edition 2021 -O -A unused_parens -C overflow-checks=yes "$dir/$test.rs" -o "$dir/$test"
  "$dir/$test"
done
sed -n '/^--- trial\/activations\/src\/ops.rs/,/^--- trial\/llama.cpp/{ /^--- trial\/llama.cpp/!p; }' tools/browser-factors.patch |
  patch --quiet --batch --fuzz=0 -o "$dir/source/ops.rs" "$dir/ops.rs"
cp prism/products/radix.rs "$dir/source/"
node native/equations/lower.mjs "$dir/source" "$dir/browser.json" browser
node --import ./tools/stream/inputs.mjs native/stream/lower.mjs "$dir/source" "$dir/stream-browser.json" "$dir/browser.json"
cp "$dir/source/"*.rs "$dir/control/"
node native/lanes/lower.mjs "$dir/source" "$dir/lanes-browser.json" "$dir/stream-browser.json"
cmp "$dir/radix.rs" "$dir/source/radix.rs"
node tools/stream/pair.mjs "$dir" "$PRISM_BROWSER_ABI" "$@" >&2
node tools/lanes/rejection.mjs "$dir" "$@"
bash tools/lanes/boundaries.sh "$dir"
# Compare every byte of the generated functions and ABI guards.
diff -u <(sed -n '/^pub fn rms(/,$p' "$dir/revised.rs") <(sed -n '/^pub fn rms(/,$p' "$dir/source/ops.rs")
node --input-type=module - "$dir" <<'JS'
import {readFileSync} from 'node:fs';
const read=name=>JSON.parse(readFileSync(process.argv[2]+'/lanes-'+name+'.json'));
console.log(JSON.stringify({linux:read('linux'),browser:read('browser')}));
JS
