#!/usr/bin/env bash
# Rebuild a decoder download from a committed release. Keep npm's local
# installation, test outputs, weight files and private state out of it.
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(realpath "${1:?existing empty output directory}")
test -d "$out" && test -z "$(ls -A "$out")"
test -z "$(git status --porcelain)"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
name=$(node -p 'require("./decoder/package.json").name')
tag=$(node -p 'require("./decoder/package.json").version')
archive="$name-$tag.tar.gz"
node tools/assemble-decoder.mjs "$work/$name"
# Create the candidate before installing dependencies. Test exactly the
# extracted archive before making it available to the release command.
tar --sort=name --format=gnu --mtime="@$(git log -1 --format=%ct)" \
  --numeric-owner --owner=0 --group=0 --mode='u+rw,go+r,go-w,a+X' \
  -C "$work" -cf - "$name" | gzip -n >"$work/$archive"
mkdir "$work/check"
tar -xzf "$work/$archive" -C "$work/check"
diff -qr "$work/$name" "$work/check/$name"
(
  cd "$work/check/$name"
  npm ci --no-audit --no-fund
  npm run verify
  npm test
)
mv "$work/$archive" "$out/"
(cd "$out"; sha256sum "$archive" >"$archive.sha256"; sha256sum -c "$archive.sha256")
