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
export CARGO_TARGET_DIR=$base/provider
export RUSTFLAGS="--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=${RUSTUP_HOME:-$HOME/.rustup}=/rustup"
cd "$tree"
cargo build --locked --release -p vtensor-backend
sha256sum "$CARGO_TARGET_DIR/release/libvtensor_backend.so"
