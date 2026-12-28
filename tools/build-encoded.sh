#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(realpath "${1:?temporary build directory}")
headers=$(realpath "${2:?Node include directory containing node_api.h}")
ggml=.local/build/native
lib=$(realpath "$ggml/build/bin")
cp tools/{decoder-reference.cpp,attention-reference.hpp,trunk-reference.hpp,dot-profile.hpp} "$work/"
patch -s -F0 -d "$work" -p1 < tools/dot-profile.patch
g++ -O2 -std=c++20 -ffp-contract=off -I"$ggml/llama.cpp/ggml/include" -I"$ggml/llama.cpp/ggml/src" \
  "$work/decoder-reference.cpp" -L"$lib" -Wl,-rpath,"$lib" -lggml-cpu -lggml-base -o "$work/profile"
g++ -std=c++20 -O2 -fPIC -shared -I"$headers" -I"$ggml/llama.cpp/ggml/include" \
  tools/encoded-rows.cpp -L"$lib" -Wl,-rpath,"$lib" -lggml-cpu -lggml-base -ldl -o "$work/encoded.node"
