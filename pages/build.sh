#!/usr/bin/env bash
# Build only in a disposable directory. GitHub Pages serves the committed result.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
export VTENSOR_SRC=$(realpath "${VTENSOR_SRC:?Set VTENSOR_SRC to a vTensor checkout}")
if [[ -n ${PAGING_FIXTURE:-} ]]; then PAGING_FIXTURE=$(realpath "$PAGING_FIXTURE"); fi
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

tar -xzf wllama.tar.gz --strip-components=1
mkdir -p llama.cpp
tar -xzf llama.tar.gz -C llama.cpp --strip-components=1
tar -xzf wasm.tgz --strip-components=1 package/esm
patch --batch -p1 < "$repo/pages/browser.patch"
patch --batch -p1 < "$repo/pages/weights.patch"

# Build the CPU runtime from the same pinned sources as the JS glue.
patch --batch --fuzz=0 -p1 < "$repo/prism/context.patch"
patch --batch --fuzz=0 -p1 < "$repo/prism/sequence.patch"
patch --batch --fuzz=0 -p1 < "$repo/prism/frontier.patch"
patch --batch -p1 < "$repo/pages/paging.patch"
patch --batch --fuzz=0 -p1 < "$repo/pages/barrier.patch"
patch --batch --fuzz=0 -p1 < "$repo/pages/gather.patch"
patch --batch --fuzz=0 -p1 < "$repo/pages/reduction.patch"
patch --batch --fuzz=0 -p1 < "$repo/pages/activations.patch"
patch --batch --fuzz=0 -p1 < "$repo/pages/delta.patch"
patch --batch --fuzz=0 -p1 < "$repo/pages/host.patch"
patch --batch --fuzz=0 -p1 < "$repo/pages/products.patch"
patch --batch --fuzz=0 -p1 < "$repo/pages/attention.patch"
patch --batch --fuzz=0 -p1 < "$repo/prism/nextn.patch"
patch --batch --fuzz=0 -p1 < "$repo/prism/scores.patch"
patch --batch --fuzz=0 -p1 < "$repo/prism/cells.patch"
patch --batch --fuzz=0 -p1 < "$repo/prism/workspace.patch"
patch --batch --fuzz=0 -p1 < "$repo/prism/placement.patch"
patch --batch --fuzz=0 -p1 < "$repo/pages/route.patch"
bash "$repo/tools/check-rank-rows.sh"
bash "$repo/pages/activations/build.sh"
node "$repo/pages/geometry.mjs"
emcc --version | grep -F '4.0.20' >/dev/null || { echo 'Use Emscripten 4.0.20' >&2; exit 1; }
emcmake cmake -B build -DEMSCRIPTEN_SYSTEM_PROCESSOR=wasm -DLLAMA_WASM_MEM64=OFF \
  -DGGML_RPC=ON -DGGML_WEBGPU=OFF -DLLAMA_BUILD_COMMON=OFF -DCMAKE_BUILD_TYPE=Release
cmake --build build --target wllama --parallel "${CMAKE_BUILD_PARALLEL_LEVEL:-$(nproc)}"
node scripts/pack_wasm.js build/wllama.wasm esm/wasm/wllama.wasm

bash "$repo/pages/overlay.sh" "$scratch"
bash examples/main/build.sh build
if [[ -n ${PAGING_FIXTURE:-} ]]; then
  node "$repo/pages/check-inference.mjs" "$PAGING_FIXTURE" --headless
fi
if [[ ${1:-} == --verify ]]; then
  (cd "$repo" && node tools/check-nextn.mjs "$scratch" && node tools/check-qwen.mjs "$scratch")
  cp "$repo/.local/qwen-comparison.json" "$repo/prism/verification.json"
  cp "$repo/.local/qwen-activations.json" "$repo/prism/activations.json"
fi
bash "$repo/pages/stage.sh" "$scratch"
