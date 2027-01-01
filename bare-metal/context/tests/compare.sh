#!/bin/bash
# Continue a qualified short pair into independent guest, lifecycle, host,
# and cross-contract observations. Leave only public receipts in records.
(
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONDONTWRITEBYTECODE=1 HARNESS="$(realpath ../..)"
control=$(realpath "${1:?control build directory}")
candidate=$(realpath "${2:?candidate build directory}")
writer=$(realpath "${3:?compatible independent writer directory}")
foreign=$(realpath "${4:?negative control directory}")
records=$(realpath "${5:?fresh short qualification directory}")
test "$#" -eq 5
for dir in "$candidate" "$control" "$writer" "$foreign"; do
    test -f "$dir/prism-board-chat.pyz"
    test -f "$dir/prism.img"
done
test -f "$records/scratch.json"
test -f "$records/result.json"
test -f "$control/prism-linear.elf"
test -x "$control/prism-chat"
test -x target/release/prism-chat
test ! -e "$records/boots.log"
test ! -e "$records/transfer.json"
test ! -e "$records/stream"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
# Reboot the same package. Keep session data and launcher diagnostics
# outside the public evidence. The test binds both deliveries to the pair.
python3 tests/launcher.py "$records" --linked
node tests/execution-allocation.mjs >"$records/workspace.json"
bash tests/context.sh "$work"
cp "$work/context.log" "$records/observed.log"
python3 tests/lifetimes.py "$candidate"
sed '/^qemu-system-/d' "$candidate/boots.log" >"$records/boots.log"
python3 tests/lifetimes.py "$records" --check-only
python3 tests/extend.py "$control/prism-board-chat.pyz" "$candidate/prism-board-chat.pyz" "$records"
python3 tests/alphabet.py --host target/release/prism-chat >"$records/host-alphabet.json"
python3 tests/targets.py "$records" --run "$candidate/prism.img" "$work/host"
python3 tests/targets.py "$records" --control "$control/prism-chat" "$candidate/prism.img" "$work/host"
cp "$work/host"/{host,control}.{out,log} "$records/"
python3 tests/targets.py "$records" --replay "$records"
python3 tests/targets.py "$records" --reverse "$control/prism-chat" "$candidate/prism.img" "$records/cpu-reverse"
python3 tests/targets.py "$records" --replay "$records/cpu-reverse"
python3 -B tests/economy.py "$records" --record "$candidate/prism.img" >"$records/economy.json"
python3 tests/ordered.py "$records"
python3 tests/integer.py "$records" system/decoder.json
cp .local/system/{continuation,profiles}.json "$records/"
python3 -B tests/grant_receipt.py "$records"
python3 -B tests/grant_isa.py "$records" --capture
cp .local/system/partition.rs "$records/partition.rs"
node tests/recording-flow.mjs --capture >"$records/recording.json"
rustc --edition=2021 --test -O -Dwarnings -Coverflow-checks=yes tests/ingress.rs -o "$work/ingress"
"$work/ingress" --nocapture
rustc --edition=2021 --test -O -Dwarnings -Coverflow-checks=yes tests/cohort.rs -o "$work/cohort"
"$work/cohort"
node tests/cohort.mjs "$records/continuation.json"
python3 -B tests/partials.py "$candidate/prism.img" "$records/board.log" >"$records/support.json"
node tests/vocabulary.mjs > "$records/vocabulary.json"
node tests/guard.mjs "$records" --linked --record-language
python3 tests/compiler_inputs.py "$records" --record
# A new comparison must reconstruct the placed image and every frame
# before its physical claims can enter the qualification record.
python3 -B tests/completion.py "$records" --image image/kernel.elf --launcher "$candidate/prism-board-chat.pyz" --capture \
    --agenda "$work/agenda.json" --effects "$work/effects.ndjson" --words "$work/words"
node tests/replay-effects.mjs "$records/completion.json" "$work/effects.ndjson" --capture
node tests/test_physical_frame.mjs "$records/completion.json"
python3 -B tests/test_emission.py "$records/completion.json" "$work/effects.ndjson"
rm "$work/effects.ndjson"
python3 -B tests/antecedents.py "$work/agenda.json" "$records/completion.json" > "$records/antecedents.md"
python3 -B tests/arithmetic_proof.py "$records" --live "$work/agenda.json" --export "$work/program.json" > "$work/arithmetic.json"
python3 -B tests/linked_proofs.py "$records" "$work/words" "$work/agenda.json" > "$work/linked-proofs.json"
mv "$work/arithmetic.json" "$work/linked-proofs.json" "$records/"
node tests/provider-authority.mjs "$records" "$work/program.json" > "$records/authority.json"
python3 -B tests/obligation_report.py "$records" > "$records/obligations.md"
python3 tests/methods.py "$records" "$control" "$candidate" > "$records/methods.json"
cp .local/system/mixture.rs "$records/fold.rs"
cp .local/system/{regions.json,workloads.rs} "$records/"
python3 tests/transfer.py "$records" "$writer/prism-board-chat.pyz" \
    "$candidate/prism-board-chat.pyz" "$foreign/prism-board-chat.pyz" "$work/session"
python3 tests/affinity.py "$records" --run "$candidate/prism-board-chat.pyz"
python3 tests/pressure_pair.py "$records" "$control" "$candidate"
# Separate instrumented replays leave the measured guest runs untouched.
python3 -B tests/record_observer.py "$records" "$candidate"
python3 tests/extent_trace.py "$records" "$candidate/prism-board-chat.pyz"
python3 tests/extent_replay.py "$records" --linked
python3 -B tests/grant_receipt.py "$records" --report >"$records/admission.md"
python3 tests/delivery.py "$records" "$candidate/prism-board-chat.pyz"
python3 tests/preparation.py "$records"
python3 tests/placement.py "$records" --linked
node tests/bindings.mjs "$records" --linked
# Retain the exact row differential with this comparison. Offline replay
# requires it for both the ordered stream and the shared phase observations.
python3 tests/run.py "$candidate/prism.img" > "$work/rows.log"
mv "$work/rows.log" "$records/rows.log"
python3 tests/streams.py "$records" system/decoder.json
python3 tests/phases.py "$records" system/decoder.json
)
