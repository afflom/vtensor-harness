#!/usr/bin/env bash
# Publish the exact tested checkout. The service follows versioned prereleases.
set -euo pipefail
cd "$(dirname "$0")/.."
notes=${1:?release notes file required}
test -s "$notes"
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
head=$(git rev-parse HEAD)
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
tag=v$(node -p 'require("./package.json").version')
title=$(node -p 'require("./prism/harness-model.json").title')
name=$(node -p 'require("./prism/harness-model.json").facets.desiredState.runtime.native.artifact')
url="https://github.com/$repo/releases/download/$tag/$name"
test "$(node --input-type=module -e 'import {product} from "./src/prism/qwen.mjs";console.log(product.download)')" = "$url"
grep -Fq "($url)" README.md
grep -Fq "($url.sha256)" README.md
test -z "$(git ls-remote --tags origin "refs/tags/$tag")"
git fetch origin main
git merge-base --is-ancestor FETCH_HEAD "$head"

work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cp ".local/$name" ".local/$name.sha256" "$work/"
digest=$(node -p 'require("./prism/verification.json").executableSha256')
model=$(node -p 'require("./prism/harness-model.json").modelKappa')
test "$(cat "$work/$name.sha256")" = "$digest  $name"
(cd "$work" && sha256sum -c "$name.sha256")
test "$("$work/$name" --version)" = "$title ${tag#v} $model"
"$work/$name" --verify > "$work/verified.json"
node -e 'const checked=require(process.argv[1]),trial=require("./prism/verification.json");
  require("node:assert/strict").deepEqual([checked.modelKappa,checked.weights],[trial.modelKappa,trial.weights])' "$work/verified.json"
npm test
test -z "$(git status --porcelain)"
test "$(git rev-parse HEAD)" = "$head"
git push origin "$head:refs/heads/main"
gh release create "$tag" "$work/$name" "$work/$name.sha256" --repo "$repo" \
  --title "$title" --prerelease --target "$head" --notes-file "$notes"
test "$(git ls-remote --tags origin "refs/tags/$tag" | cut -f1)" = "$head"
gh release download "$tag" --repo "$repo" --dir "$work/published"
cmp "$work/published/$name.sha256" "$work/$name.sha256"
(cd "$work/published" && sha256sum -c "$name.sha256")
