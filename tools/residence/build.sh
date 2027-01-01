#!/usr/bin/env bash
# Recreate the verified control load image, including the source path the
# original compiler embedded in assert diagnostics. The next build uses
# a stable virtual prefix independent of the temporary extraction path.
set -euo pipefail
tree=$(realpath "${1:?admitted tree}")
work=$(realpath "${2:?scratch with control/bin/verify-stream}")
crate=$(realpath "${3:?pinned upstream archive}")
mkdir -p "$work"/{alias,baseline}/bin "$work/variant/native/activation"
if ! test -L "$work/variant/pages";then ln -s "$tree/pages" "$work/variant/pages";fi
node native/residence/realize.mjs "$tree" prism/residence/demand.json "$work/variant/native/activation" > "$work/realization.json"
mapfile -t previous < <(strings "$work/control/bin/verify-stream" | sed -nE 's@^(/tmp/tmp\.[a-zA-Z0-9]+)/c/blake3\.c$@\1@p')
test "${#previous[@]}" -eq 1
compile(){
  local src=$1 output=$2 prefix=$3
  (cd "$src";export prefix;sed 's|^cc -std|cc "-ffile-prefix-map=$tmp=$prefix" -std|' "$tree/native/activation/build.sh" | bash -s -- "$output" "$crate")
}
# The compiler receives only validated paths and the archived Crate.
compile "$tree" "$work/baseline/bin/verify-stream" "${previous[0]}"
# Ignore compiler temporary object names only in the comparison.
# All trials use the untouched verifier from the signed release.
for side in control baseline;do
  objcopy --strip-debug "$work/$side/bin/verify-stream" "$work/$side.cmp"
done
cmp "$work"/{baseline,control}.cmp
compile "$work/variant" "$work/alias/bin/verify-stream" blake3
objcopy --strip-debug "$work/alias/bin/verify-stream"
sha256sum "$work"/{alias,control}/bin/verify-stream
