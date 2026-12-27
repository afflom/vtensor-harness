#!/usr/bin/env bash
# Pass an existing blake3 crate archive. Emscripten version matches pages/build.sh.
set -euo pipefail
cd "$(dirname "$0")/../.."
archive=${1:?Supply the blake3 1.8.9 crate from Cargo}
echo "68fe79e887dd9b3d00ffb29973ff39df3d99b81e6fefbde49636989bd56264d6  $archive" | sha256sum -c -
emcc --version | grep -F '4.0.20' >/dev/null
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
tar -xzf "$archive" -C "$scratch" --strip-components=1
emcc -O3 -DNDEBUG -flto -msimd128 -msse4.1 -I"$scratch/c" pages/verifier/payload.c \
  -sINITIAL_HEAP=0 --no-entry -o "$scratch/verify.wasm"
cp "$scratch/LICENSE_CC0" pages/licenses/blake3-CC0.txt
node tools/check-verifier.mjs "$scratch/verify.wasm" > "$scratch/verifier.json"
cp "$scratch/verifier.json" prism/verifier.json
