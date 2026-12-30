#!/usr/bin/env bash
# Called from the ordinary provider build with its admitted dependency.
set -euo pipefail
dir=${1:?new directory required}
src=${2:?lowered vTensor source required}
library=${3:?admitted Verdant arithmetic required}
mkdir "$dir"
cp "$src/"{declarations.rs,rows.rs,dense.rs,grid.bin,consequence.rs,view.rs} tools/words/check.rs "$dir/"
sed -n '/^fn exact_codebook_product/,/^}/p' "$src/runner.rs" > "$dir/exact.rs"
rustc --edition 2021 -O -C panic=abort -L "dependency=$(dirname "$library")" \
  --extern "verdant_tensor=$library" "$dir/check.rs" -o "$dir/check"
read -r width keys heads < <(node -e '
 const {d,top,heads}=require("./prism/trunk.json").parameters.attention;
 console.log(d,top,heads)')
"$dir/check" "$width" "$keys" "$heads"
