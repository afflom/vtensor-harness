#!/usr/bin/env bash
# Verify the immutable release tree and Pages' served bytes after deployment.
set -euo pipefail
cd "$(dirname "$0")/.."
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
site=$(gh api "repos/$repo/pages" --jq .html_url)
head=$(git rev-parse HEAD)
tag=v$(node -p 'require("./package.json").version')
build=$(gh api "repos/$repo/pages/builds/latest" --jq '[.commit,.status]|join(" ")')
test "$(git ls-remote --tags origin "refs/tags/$tag" | cut -f1)" = "$head"
if [[ "$build" != "$head built" ]];then
  echo "Expected a completed Pages build of $head. Observed $build" >&2
  exit 1
fi
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
node --input-type=module <<'NODE'
import {publishedWorker} from './tools/worker-identity.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const worker=JSON.parse(readFileSync('prism/worker.json'));
const graph=JSON.parse(readFileSync('prism/harness-model.json'));
assert.equal(worker.modelKappa,graph.modelKappa);
assert.equal(worker.workerSha256,publishedWorker());
NODE
worker=$(grep -lF 'var PrismFrame=' _app/immutable/chunks/*.js)
for path in index.html service-worker.js "$worker" _app/immutable/assets/*.wasm;do
  curl -fsSL "$site$path" -o "$work/body"
  git show "$head:$path" | cmp - "$work/body"
  echo "Verified $site$path"
done
