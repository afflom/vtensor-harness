#!/usr/bin/env bash
set -euo pipefail
d=$(realpath "${1:?disposable directory}")
test ! -e "$d/rows"
export CARGO_NET_OFFLINE=true;dir="$d/rows";mkdir -p "$dir";source <(sed -n '/^mkdir "\$dir\/source"/,/^node native\/lanes\/lower.mjs/p' tools/lanes/check.sh)
node native/subwords/lower.mjs "$dir/source" "$dir/subwords-linux.json" "$dir/lanes-linux.json"
mv "$dir/source" "$dir/linux";mkdir "$dir/source";cp prism/products/exponential.rs "$dir/source";source <(sed -n '/^sed -n .*trial\\\/activations/,/^node native\/lanes\/lower.mjs/p' tools/lanes/check.sh)
node native/subwords/lower.mjs "$dir/source" "$dir/subwords-browser.json" "$dir/lanes-browser.json"
mv "$dir/source" "$dir/browser";cmp "$dir/browser/radix.rs" "$dir/linux/radix.rs"
for host in linux browser; do
  cp -r "$dir/$host" "$dir/$host-new"
  node native/factors/lower.mjs "$dir/$host-new" "$d/$host.json" "$dir/subwords-$host.json"
done
for host in linux browser;do dir="$d/$host";mkdir -p "$dir";cp tools/factors/check.rs "$dir";ln -sfn "$d/rows/$host" "$dir/control";ln -sfn "$d/rows/$host-new" "$dir/candidate";done
rustc --edition 2021 -O -Ctarget-cpu=native "$d/linux/check.rs" -o "$d/linux/check"
rustc --edition 2021 -O --target wasm32-unknown-unknown --crate-type cdylib -Ctarget-feature=+simd128 "$d/browser/check.rs" -o "$d/browser/check.wasm"

node tools/factors/measure.mjs "$d"
