#!/usr/bin/env bash
# Build only in a disposable directory. GitHub Pages serves the committed result.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
cd "$scratch"

get() {
  curl --fail --location --retry 3 --silent --show-error "$1" --output "$2"
  printf '%s  %s\n' "$3" "$2" | sha256sum --check -
}
get https://codeload.github.com/ngxson/wllama/tar.gz/334dd6b449006215d73f6597d35143a486aac088 wllama.tar.gz \
  7b4a7df86ef89c255aaeb7b7249d6e04fde34e04268a887f66a3e69ec0af4eb7
get https://codeload.github.com/ggml-org/llama.cpp/tar.gz/08c00f2becc85024ef5cb4d705e402bf9a65b0a0 llama.tar.gz \
  e5dba5c3333fcb8cf34e0f2412b71e1995c8ce00c380826edd31f2e0b10ea83a
get https://registry.npmjs.org/@wllama/wllama/-/wllama-4.1.0.tgz wasm.tgz \
  df8a6c894a2584247534c8a83f92a8b4e0633ad290c84964c4577caac3de366f
get https://registry.npmjs.org/@wllama/wllama-compat/-/wllama-compat-4.1.0.tgz compat.tgz \
  9a487cb990da45084a835a871cb8860f87858b0876e55aef06138d6b369a8da2

tar -xzf wllama.tar.gz --strip-components=1
mkdir -p llama.cpp compat
tar -xzf llama.tar.gz -C llama.cpp --strip-components=1 --wildcards '*/ui' '*/LICENSE'
tar -xzf wasm.tgz --strip-components=1 package/esm
tar -xzf compat.tgz -C compat --strip-components=1 package/wasm
patch --batch -p1 < "$repo/pages/browser.patch"

overlay=examples/main/overlay/src/lib/wllama
cp "$repo/pages/"{startup.mjs,QwenStart.svelte} "$overlay/"
mkdir -p "$overlay/prism"
cp "$repo"/node_modules/prism-code/src/{errors,sha256,blake3,uorc}.mjs "$overlay/prism/"
sed 's|../../node_modules/prism-code/src/|./prism/|g' "$repo/src/packer/local-model.mjs" > "$overlay/local-model.mjs"
bash examples/main/build.sh build
bash "$repo/pages/stage.sh" "$scratch"
