#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
build=${1:?prepared wllama directory}
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
ggml=.local/build/native
# Replaying an earlier numerical reference requires its actual libraries.
# The comparison receipt always identifies the binaries used in the run.
lib=$(realpath "${2-$ggml/build/bin}")
export LD_LIBRARY_PATH="$lib"
cp tools/{decoder-reference.cpp,attention-reference.hpp,trunk-reference.hpp,dot-profile.hpp} "$work/"
patch -s -F0 -d "$work" -p1 < tools/dot-profile.patch
g++ -O2 -std=c++20 -ffp-contract=off -I"$ggml/llama.cpp/ggml/include" -I"$ggml/llama.cpp/ggml/src" \
  "$work/decoder-reference.cpp" -L"$lib" -Wl,-rpath,"$lib" -lggml-cpu -lggml-base -o "$work/profile"
node tools/dot-profile.mjs "$build" "$work" "$lib"
