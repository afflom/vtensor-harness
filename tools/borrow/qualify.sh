#!/usr/bin/env bash
# Do not overlap the team timing run with the cross-release inference.
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath "${1:?prepared Linux application}")
out=$(realpath -m "${2:?new directory}")
prior=$(realpath "${3:?authenticated previous executable}")
# Attach the existing projection stream to the public team check. Keep
# the original overlap-first ordering, admission and capacity envelope.
node --input-type=module - "$tree" <<'JS'
import {schedule} from './tools/demand/stage.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const path=join(process.argv[2],'tools');
writeFileSync(join(path,'borrow-teams.mjs'),schedule(readFileSync(join(path,'check-teams.mjs'),'utf8')));
JS
check=tools/workspace/verify.sh
grep -Fxq '    args=(tools/check-teams.mjs)' "$check"
bash -c "$(sed 's@args=(tools/check-teams.mjs)@args=(tools/borrow-teams.mjs overlap isolated)@' "$check")" "$check" "$tree" "$out"
node tools/borrow/fixtures.mjs "$tree" readers > "$out/readers.jsonl"
node tools/borrow/fixtures.mjs "$tree" check > "$out/barriers.json"
node tools/borrow/fixtures.mjs "$tree" cleanup > "$out/cleanup.json"
node tools/witness/check.mjs "$tree" > "$out/leases.json"
node tools/overlap/retirement.mjs "$tree" > "$out/retirement.json"
cp "$tree/prism/"{emission,flow}.json "$out/"
node tools/words/verify.mjs "$out" "$tree/.local/build/words.jsonl"
cp "$tree/.local/build/borrow.log" "$out/"
node tools/borrow/joins.mjs "$tree/.local/build" > "$out/joins.json"
(cd "$tree" && node tools/continuity/probe.mjs) > "$out/probe.json"
node tools/continuity/verify.mjs "$out" issue
node tools/dependencies/parent.mjs trial "$tree/.local/prism" > "$out/branches.json"
node tools/borrow/upgrade.mjs "$tree" "$prior" > "$out/upgrade.json"
node tools/rows/check.mjs "$tree" > "$out/scheduling.json"
node tools/borrow/fixtures.mjs "$tree" retention > "$out/retention.json"
node tools/dependencies/check.mjs "$tree" > "$out/relations.json"
node tools/rows/trial.mjs "$tree/.local/prism" > "$out/reads.json"
cp prism/dependencies/before.json "$out/before.json"
node tools/dependencies/trial.mjs "$tree/.local/prism" > "$out/after.json"
node tools/borrow/verify.mjs "$out" issue "$tree/.local/prism"
