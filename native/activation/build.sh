#!/usr/bin/env bash
# Compile the upstream dispatcher for the admitted Linux x86-64 host.
set -euo pipefail
output=${1:?output executable}
archive=${2:?supply the crate used by pages/verifier/build.sh}
hash=$(sed -nE 's/^echo "([0-9a-f]+)  .*/\1/p' pages/verifier/build.sh)
test -n "$hash"
printf '%s  %s\n' "$hash" "$archive" | sha256sum --check -
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
tar -xzf "$archive" -C "$tmp" --strip-components=1
cmp "$tmp/LICENSE_CC0" pages/licenses/blake3-CC0.txt
c="$tmp/c"
cc -std=gnu11 -Wall -Werror -O3 -I"$c" native/activation/stream.c \
  "$c"/{blake3,blake3_dispatch,blake3_portable}.c "$c"/*_x86-64_unix.S -o "$output"
