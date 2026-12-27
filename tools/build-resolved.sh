#!/usr/bin/env bash
# Keep the sealed package, model admission and running service unchanged.
# Both builds start from the same pinned native adapter. 'serial' reproduces
# the first full-route measurement. Neither switch exists in the serving API.
set -euo pipefail
cd "$(dirname "$0")/.."
base=$PWD/.local/resolved
mkdir -p "$base"
patch --batch --fuzz=0 -o "$base/stage.mjs" tools/stage-leaves.mjs <tools/down.patch
case "$1" in
  serial) : > "$base/price.sh" ;;
  demand)
    cat >"$base/price.sh" <<'PRICE'
patch --batch --fuzz=0 -d "$src" -p1 < tools/priced-probes.patch
cp prism/products/eligibility.rs "$src/products/"
printf '\n#[path="eligibility.rs"]\nmod eligibility;\n' >>"$src/products/admission.rs"
PRICE
    ;;
  *) exit 2 ;;
esac
# MUL_MAT_ID has one expert list per position (activation axis 2).
echo 'patch --batch --fuzz=0 -d "$src" -p1 < tools/positions.patch' >>"$base/price.sh"
sed -e 's|^cd "$(dirname "$0")/.."$|cd "$PWD"|' \
    -e 's|^base=.*|base=$PWD/.local/resolved|' \
    -e '/^node native\/vector.mjs/{
      h
      s|>> .*|> "$base/prior.rs"|
      p
      g
      s@node native/vector.mjs@node native/resolve-vector.mjs@
      s@ >> @ | tee "$base/fast.rs" >> @
    }' \
    -e 's|node tools/stage-leaves.mjs|node .local/resolved/stage.mjs|' \
    -e '/^export CARGO_TARGET_DIR/i source .local/resolved/price.sh' \
    -e '/^reference=/,$d' native/provider.sh > "$base/build.sh"
cat >>"$base/build.sh" <<'VERIFY'
library=$(artifact vtensor_vector_swiglu)
cp "$repo/native/check-vector.rs" "$base/"
rustc --edition 2021 -O -Cpanic=abort -L "dependency=$(dirname "$library")" \
  --extern "vtensor_vector_swiglu=$library" "$base/check-vector.rs" -o "$base/compare"
"$base/compare" | tee "$base/activation.log"
VERIFY
bash "$base/build.sh"
