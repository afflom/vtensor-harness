#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prior prepared UI}")
work=$(realpath -m "${2:?new work directory}")
mkdir "$work"
mkdir "$work/results"
bash tools/successors/stage.sh "$source" "$work/app"
node tools/access/site.mjs "$work/app"
node tools/access/measure.mjs "$source" coding before after after before > "$work/coding.jsonl"
node tools/access/suite.mjs "$work/app" "$work/results/browser.json"
bash tools/equations/site.sh "$work/app"
bash pages/stage.sh "$work/app"
node tools/access/verify.mjs "$work/results" "$work/coding.jsonl"
