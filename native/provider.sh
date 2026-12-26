#!/usr/bin/env bash
# The provider is built outside the user's source tree, from tracked files only.
set -euo pipefail
cd "$(dirname "$0")/.."
binding=$(node -p "require('./prism/harness-model.json').facets.desiredState.runtime.native.vTensor")
base=$PWD/.local/build
mkdir -p "$base"
# Rust dependency identities include path overrides. Keep their relative
# location stable and take exclusive ownership before installing the trap.
root=$base/provider-source
mkdir "$root"
trap 'rm -rf -- "$root"' EXIT
tree=$root/vtensor
mkdir "$tree"
git -C "${VTENSOR_SRC:?Set VTENSOR_SRC to an afflom/vTensor checkout}" archive "$binding" | tar x -C "$tree"
for stage in reuse visits lanes virtual; do
  patch --batch --fuzz=0 -d "$tree" -p1 < "native/$stage.patch"
done
export CARGO_TARGET_DIR=$base/provider
export RUSTFLAGS="--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=${RUSTUP_HOME:-$HOME/.rustup}=/rustup"
# Keep the downloaded checkout immutable. Expose the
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
# Keep Verdant's workspace metadata and certified dependencies at the exact
# revision selected by Cargo. Change only the codebook row evaluator.
tensor=$(node -e '
  const matches = require("./metadata.json").packages.filter(p => p.name === "verdant-tensor");
  if (matches.length !== 1) throw Error("Ambiguous Verdant tensor");
  console.log(require("path").dirname(matches[0].manifest_path));
')
mkdir -p ../verdant/crates
cp "$tensor/../../Cargo.toml" ../verdant/
cp -R "$tensor" ../verdant/crates/
# A copied manifest has no Git source context for its internal path
# dependencies. Restore their original locked Git source explicitly.
node - <<'NODE'
const fs = require('node:fs');
const file = '../verdant/crates/verdant-tensor/Cargo.toml';
const pkg = require('./metadata.json').packages.find(p => p.name === 'verdant-tensor');
const src = new URL(pkg.source.slice('git+'.length));
const rev = src.searchParams.get('rev');
if (!rev || src.hash !== '#' + rev) throw Error('Verdant must be pinned');
src.search = src.hash = '';
const names = new Set(pkg.dependencies.filter(d => d.source === pkg.source).map(d => d.name));
const result = fs.readFileSync(file, 'utf8').replace(/^(\w+)(\s*=\s*\{[^\n]*?)path = "\.\.\/\.\.\/generated\/[^"]+"/gm,
  (_, name, head) => {
    if (!names.delete(name)) throw Error('Unexpected generated dependency ' + name);
    return name + head + 'git = "' + src.href + '", rev = "' + rev + '"';
  });
if (names.size) throw Error('Unresolved Verdant dependencies');
fs.writeFileSync(file, result);
NODE
patch --batch --fuzz=0 -d ../verdant/crates/verdant-tensor -p1 < "$repo/native/verdant.patch"
printf 'paths = ["grouped", "../verdant/crates/verdant-tensor"]\n' > .cargo/specialize.toml
cargo --config .cargo/specialize.toml build --locked --release -p vtensor-backend
sha256sum "$CARGO_TARGET_DIR/release/libvtensor_backend.so"
