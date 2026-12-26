#!/usr/bin/env bash
# The provider is built outside the user's source tree, from tracked files only.
set -euo pipefail
cd "$(dirname "$0")/.."
binding=$(node -p "require('./prism/harness-model.json').facets.desiredState.runtime.native.vTensor")
base=$PWD/.local/build
mkdir -p "$base"
tree=$(mktemp -d "$base/provider.XXXXXXXX")
trap 'rm -rf -- "$tree"' EXIT
git -C "${VTENSOR_SRC:?Set VTENSOR_SRC to an afflom/vTensor checkout}" archive "$binding" | tar x -C "$tree"
patch --batch --fuzz=0 -d "$tree" -p1 < native/reuse.patch
export CARGO_TARGET_DIR=$base/provider
export RUSTFLAGS="--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=${RUSTUP_HOME:-$HOME/.rustup}=/rustup"
# Keep the lockfile and the downloaded checkout immutable. Expose the
# generated request tag to the compiler at each grouped-quantization call.
repo=$PWD
cd "$tree"
host=$(rustc -vV | awk '/^host:/ { print $2 }')
cargo metadata --format-version 1 --locked --filter-platform "$host" > metadata.json
source_manifest=$(node -e '
  const matches = require("./metadata.json").packages.filter(p => p.name === "verdant_grouped_affine");
  if (matches.length !== 1) throw Error("Ambiguous Verdant grouped product");
  console.log(matches[0].manifest_path);
')
mkdir grouped
cp -R "$(dirname "$source_manifest")/src" "$source_manifest" grouped/
patch --batch --fuzz=0 -d grouped -p1 < "$repo/native/specialize.patch"
printf 'paths = ["grouped"]\n' > .cargo/specialize.toml
cargo --config .cargo/specialize.toml build --locked --release -p vtensor-backend
sha256sum "$CARGO_TARGET_DIR/release/libvtensor_backend.so"
