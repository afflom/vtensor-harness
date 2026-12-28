#!/usr/bin/env bash
# Read a complete pinned shard on stdin. Publish only after checking the
# decoded bytes, leaving the original stream and existing sources untouched.
set -euo pipefail
cd "$(dirname "$0")/.."
dir=${1:?destination directory}
name=${2:?shard name from prism/muse/headers.json}
digest=$(node -e 'const file=require("./prism/muse/headers.json").files.find(f=>f.name===process.argv[1]); if(!file)throw Error("Unknown shard"); console.log(file.sha256)' "$name")
mkdir -p "$dir"
work=$(mktemp -d "$dir/.framing.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
g++ -std=c++20 -O2 tools/frame-shard.cpp -lzstd -o "$work/frame"
"$work/frame" "$work/index" > "$work/data.zst"
zstd -qdc "$work/data.zst" | sha256sum | grep -F "$digest "
test ! -e "$dir/$name"
ln "$work/index" "$dir/$name.map"
ln "$work/data.zst" "$dir/$name.zst"
