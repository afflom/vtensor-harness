#!/usr/bin/env bash
# Build the exact GGML host ABI against which vTensor is verified.
set -euo pipefail
cd "$(dirname "$0")/.."
base=$PWD/.local/build
root=$base/native
mkdir -p "$root"
binding() { node -p "require('./prism/harness-model.json').facets.desiredState.runtime.native.$1"; }
revision=$(binding llama)
archive=$base/llama.tar.gz
if [[ ! -f $archive ]]; then
  curl --fail --silent --show-error --location "https://codeload.github.com/ggml-org/llama.cpp/tar.gz/$revision" -o "$archive"
fi
printf '%s  %s\n' "$(binding sourceSha256)" "$archive" | sha256sum --check -
mkdir -p "$root/llama.cpp"
tar xzf "$archive" --strip-components=1 -C "$root/llama.cpp"
# Native vTensor reserves stable virtual regions for the full GGUF context.
# Keep the host's original layout and let the provider commit touched pages.
patch --batch --fuzz=0 -d "$root" -p1 < native/qwen-tokenizer.patch
patch --batch --fuzz=0 -d "$root" -p1 < native/ple.patch
patch --batch --fuzz=0 -d "$root" -p1 < prism/sequence.patch
patch --batch --fuzz=0 -d "$root" -p1 < prism/frontier.patch
patch --batch --fuzz=0 -d "$root" -p1 < native/demand.patch
patch --batch --fuzz=0 -d "$root" -p1 < prism/nextn.patch
patch --batch --fuzz=0 -d "$root" -p1 < prism/scores.patch
patch --batch --fuzz=0 -d "$root" -p1 < native/cancel.patch
patch --batch --fuzz=0 -d "$root" -p1 < native/idle.patch
patch --batch --fuzz=0 -d "$root" -p1 < native/locality.patch
patch --batch --fuzz=0 -d "$root" -p1 < prism/workspace.patch
patch --batch --fuzz=0 -d "$root" -p1 < native/branch.patch
patch --batch --fuzz=0 -d "$root" -p1 < native/concurrent.patch
patch --batch --fuzz=0 -d "$root" -p1 < native/continuation.patch
patch --batch --fuzz=0 -d "$root" -p1 < native/occupancy.patch
patch --batch --fuzz=0 -d "$root" -p1 < native/prefill.patch
patch --batch --fuzz=0 -d "$root" -p1 < native/retirement.patch
patch --batch --fuzz=0 -d "$root" -p1 < native/extent.patch
rustc --edition 2021 -O -Cpanic=abort -Crelocation-model=pic --crate-type staticlib native/scores.rs -o "$root/libprism_scores.a"
printf '\ntarget_link_libraries(llama-server-impl PRIVATE "%s/libprism_scores.a")\n' "$root" >> "$root/llama.cpp/tools/server/CMakeLists.txt"
cmake -S "$root/llama.cpp" -B "$root/build" -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=ON \
  "-DCMAKE_C_FLAGS=-ffile-prefix-map=\"$root/llama.cpp\"=llama.cpp" \
  "-DCMAKE_CXX_FLAGS=-ffile-prefix-map=\"$root/llama.cpp\"=llama.cpp" \
  -DLLAMA_BUILD_COMMIT="$revision" -DLLAMA_BUILD_NUMBER=0 \
  -DGGML_BACKEND_DL=ON -DGGML_NATIVE=OFF -DGGML_CPU=ON -DLLAMA_USE_PREBUILT_UI=OFF \
  -DLLAMA_BUILD_UI=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF \
  -DLLAMA_BUILD_SERVER=ON -DCMAKE_SKIP_RPATH=ON
cmake --build "$root/build" --target llama-server --parallel "${CMAKE_BUILD_PARALLEL_LEVEL:-$(nproc)}"
cc -O2 -Wall -Werror native/verify-stream.c -o "$root/build/bin/verify-stream"
