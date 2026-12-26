#!/usr/bin/env bash
# Compile the exact portable subset imported by src/lib.rs without the native registry.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
flags=(--edition 2021 --target wasm32-unknown-unknown -C target-feature=+simd128 -C opt-level=s -C panic=abort -C strip=symbols)
deps=()
while read -r project revision path digest; do
  [[ "$project" != '#' && -n "$project" ]] || continue
  case "$project" in
    vTensor) root=${VTENSOR_SRC:-} ;;
    vRAM) root=${VRAM_SRC:-} ;;
    *) exit 1 ;;
  esac
  name=$(basename "$(dirname "$(dirname "$path")")")
  src="$tmp/$name.rs"
  if [[ -n "$root" ]]; then
    cp "$root/$path" "$src"
  else
    curl --fail --location --retry 3 --silent --show-error \
      "https://raw.githubusercontent.com/afflom/$project/$revision/$path" -o "$src"
  fi
  printf '%s  %s\n' "$digest" "$src" | sha256sum --check --status -
  rustc "${flags[@]}" --crate-type rlib --crate-name "$name" "$src" -o "$tmp/lib$name.rlib"
  deps+=(--extern "$name=$tmp/lib$name.rlib")
done < tools/kernels.lock
rustc "${flags[@]}" "${deps[@]}" --crate-type cdylib --crate-name tensor_harness \
  -C link-arg=--import-memory -C link-arg=--export=__heap_base src/lib.rs -o "$tmp/harness.wasm"
cp "$tmp/harness.wasm" dist/harness.wasm
rustc "${flags[@]}" --crate-type cdylib -C link-arg=-zstack-size=65536 src/substrate.rs -o "$tmp/substrate.wasm"
node tools/seal-substrate.mjs "$tmp/substrate.wasm"
