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
cp prism/products/{rows.rs,consequence.rs,grid.bin,ops.rs,exponential.rs} "$tree/crates/conformance/src/"
# Resolve operation and storage IDs from the exact imported GGML declarations.
node --input-type=module - "$tree" <<'NODE'
import {readFileSync,writeFileSync} from 'node:fs';
const root = process.argv[2];
const catalog=readFileSync(root+'/model/ggml-declarations.toml','utf8');
const ids=['GGML_OP_ADD','GGML_OP_SCALE','GGML_OP_CONCAT','GGML_OP_REPEAT','GGML_OP_DSV4_HC_POST',
  'GGML_OP_MUL','GGML_OP_SSM_CONV','GGML_OP_GLU','GGML_GLU_OP_SWIGLU',
  'GGML_OP_UNARY','GGML_UNARY_OP_SIGMOID','GGML_UNARY_OP_SILU','GGML_OP_RMS_NORM','GGML_OP_DSV4_HC_PRE','GGML_TYPE_BF16','GGML_TYPE_F16','GGML_OP_CPY','GGML_OP_CONT','GGML_OP_GET_ROWS','GGML_TYPE_I32','GGML_TYPE_F32','GGML_TYPE_Q8_0','GGML_TYPE_IQ4_NL'];
const entries=[...catalog.matchAll(/^symbol = "(\w+)"\nvalue = (\d+)$/gm)];
const definitions=ids.map(id=>{
  const match=entries.filter(m=>m[1]===id);
  if(match.length!==1) throw Error('Ambiguous GGML declaration '+id);
  return 'pub const '+id+': core::ffi::c_int = '+match[0][2]+';';
});
writeFileSync(root+'/crates/conformance/src/declarations.rs',definitions.join('\n')+'\n');
NODE
src="$tree/crates/conformance/src"
cp native/pointwise.rs "$src/"
cp native/schedule.rs native/expert.rs native/dense.rs prism/products/lifecycle.rs "$src/"
node tools/emit-lifecycle.mjs | cmp - "$src/lifecycle.rs"
node prism/products/vector.mjs "$src/runner.rs" "$tree/generated/typed/packages/rust-core/vtensor_vector_swiglu/src/lib.rs" > "$src/vector.rs"
node native/vector.mjs "$src/runner.rs" "$tree/generated/typed/packages/rust-core/vtensor_vector_swiglu/src/lib.rs" >> "$src/vector.rs"
for stage in reuse visits lanes virtual products host ops pointwise queries lease striped schedule projection coordinate dense index; do
  patch --batch --fuzz=0 -d "$tree" -p1 < "native/$stage.patch"
done
node tools/stage-leaves.mjs "$src"
cp native/capacity.rs "$src/"
patch --batch --fuzz=0 -d "$src" -p1 < native/leaves.patch
rustc --edition 2021 --test native/capacity.rs -o "$root/check-capacity"
"$root/check-capacity"
export CARGO_TARGET_DIR=$base/provider
export RUSTFLAGS="--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix=${RUSTUP_HOME:-$HOME/.rustup}=/rustup"
# Keep the downloaded checkout immutable. Expose the
# generated request tag to the compiler at each grouped-quantization call.
repo=$PWD
cd "$tree"
host=$(rustc -vV | awk '/^host:/ { print $2 }')
cargo metadata --format-version 1 --locked --filter-platform "$host" > metadata.json
node "$repo/prism/products/exponential.mjs" metadata.json | cmp - "$repo/prism/products/exponential.rs"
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
patch --batch --fuzz=0 -d ../verdant/crates/verdant-tensor -p1 < "$repo/native/encoding.patch"
patch --batch --fuzz=0 -d ../verdant/crates/verdant-tensor -p1 < "$repo/native/mean.patch"
cp "$repo/prism/products/weighted.rs" ../verdant/crates/verdant-tensor/src/linear/
printf 'paths = ["grouped", "../verdant/crates/verdant-tensor"]\n' > .cargo/specialize.toml
cargo --config .cargo/specialize.toml build --locked --release -p vtensor-backend --message-format=json-render-diagnostics > artifacts.jsonl
# Identify the reference implementation used by this exact build, even when
# the Cargo cache contains several revisions of the same crate.
artifact() {
node --input-type=module -e '
  import {readFileSync} from "node:fs";
  const libraries = readFileSync("artifacts.jsonl","utf8").trim().split("\n")
    .map(line=>JSON.parse(line))
    .filter(a=>a.reason==="compiler-artifact" && a.target.name===process.argv[1])
    .flatMap(a=>a.filenames.filter(name=>name.endsWith(".rlib")));
  if (libraries.length !== 1) throw Error("Expected one Verdant reference");
  console.log(libraries[0]);' "$1"
}
reference=$(artifact verdant_tensor)
rustc --edition 2021 -O -Cpanic=abort -L "dependency=$(dirname "$reference")" \
  --extern "verdant_grouped_affine=$(artifact verdant_grouped_affine)" \
  --extern "verdant_tensor=$reference" "$repo/prism/products/grid.rs" -o "$root/grid"
"$root/grid" | cmp - "$repo/prism/products/grid.bin"
rustc --edition 2021 -O -Cpanic=abort -L "dependency=$(dirname "$reference")" \
  --extern "verdant_tensor=$reference" "$repo/prism/products/reference.rs" -o "$root/check-rows"
"$root/check-rows"
# Use the upstream accumulator as the oracle, independently of the lowering.
cp "$tensor/src/linear/weighted_mean.rs" "$root/original.rs"
cp "$repo/native/check-mean.rs" "$repo/prism/products/weighted.rs" "$root/"
rustc --edition 2021 -O -Cpanic=abort -L "dependency=$(dirname "$reference")" \
  --extern "verdant_tensor=$reference" \
  --extern "verdant_weighted_pivot=$(artifact verdant_weighted_pivot)" \
  --extern "verdant_weighted_blend=$(artifact verdant_weighted_blend)" \
  --extern "verdant_weighted_reciprocal=$(artifact verdant_weighted_reciprocal)" \
  "$root/check-mean.rs" -o "$root/check-mean"
"$root/check-mean"
# Keep the reference programs independent of the production lowering.
cp "$repo/native/check-projection.rs" "$root/"
cp "$tensor/src/linear/grouped.rs" "$root/original-grouped.rs"
sed -n '/^fn encode_q8_with_scale</,/^}/p' "$tensor/src/linear.rs" > "$root/original-symmetric.rs"
mkdir "$root/original" "$root/lowered"
cp "$repo/prism/products/"{ops,exponential}.rs "$root/original/"
cp "$src/"{ops,exponential}.rs "$root/lowered/"
cp "$repo/native/check-dense.rs" "$root/"
cp "$repo/prism/products/"{rows.rs,consequence.rs,grid.bin} "$root/original/"
cp "$src/dense.rs" "$root/lowered/"
cp "$src/consequence.rs" "$root/lowered/"
sed '/^\/\/ The typed vTensor matrix/,$d' "$src/rows.rs" > "$root/lowered/rows.rs"
rustc --edition 2021 -O -Cpanic=abort "$root/check-dense.rs" -o "$root/check-dense"
"$root/check-dense"
rustc --edition 2021 -O -Cpanic=abort -L "dependency=$(dirname "$reference")" \
  --extern "verdant_tensor=$reference" \
  --extern "verdant_grouped_q8=$(artifact verdant_grouped_q8)" \
  --extern "verdant_symmetric_q8=$(artifact verdant_symmetric_q8)" \
  --extern "verdant_scalar_f32=$(artifact verdant_scalar_f32)" \
  "$root/check-projection.rs" -o "$root/check-projection"
"$root/check-projection"
# Exercise full and partial futex words, as well as joining on scope exit.
cp "$repo/native/check-slots.rs" "$root/"
sed -n '/^    struct Job {/,/^    struct Pool {/ { /    struct Pool {/!p; }
        /^    struct Batch</,/^    pub(super) struct Execution {/ { /    pub(super) struct Execution {/!p; }' \
    "$src/runner.rs" > "$root/slots.rs"
rustc --edition 2021 -O -Cpanic=abort --extern "libc=$(artifact libc)" \
  "$root/check-slots.rs" -o "$root/check-slots"
"$root/check-slots"
sha256sum "$CARGO_TARGET_DIR/release/libvtensor_backend.so"
