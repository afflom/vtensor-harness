#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/context"
export PYTHONDONTWRITEBYTECODE=1
if [[ $# == 2 && $1 == --complete ]]; then
    # This gate cannot attest a release from archived metadata alone.
    export HARNESS="$(realpath ../..)"
    bash ../check.sh --laws
    bash tests/rebuild.sh
    python3 -B tests/test_linked_function.py
    exec bash tests/strict.sh "$2"
fi
if (( $# > 1 )) || { (( $# == 1 )) && [[ $1 != --laws ]]; }; then
    echo 'usage: bash bare-metal/check.sh [--laws|--complete /absolute/path/to/prism-board-chat.pyz]' >&2
    exit 2
fi
# Keep generated inputs, compiled proofs and logs out of an active build.
export HARNESS="$(realpath ../..)"
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
ln -s "$HARNESS/prism" "$root/prism"
mkdir -p "$root/src/prism"
ln -s "$HARNESS/src/prism/intent.mjs" "$root/src/prism/intent.mjs"
tmp="$root/bare-metal"
mkdir -p "$tmp/context"
cp -R ../inputs ../src "$tmp/"
cp -R checks system tests examples src Cargo.toml Cargo.lock lean-toolchain index.py inputs.py checkpoint.json "$tmp/context/"
cd "$tmp/context"
python3 tests/boundary.py
rustc --edition=2021 -Dwarnings --test -Coverflow-checks=yes tests/mapping.rs -o "$tmp/test-mapping"
"$tmp/test-mapping"
python3 tests/test_control.py
python3 tests/test_execution.py
python3 tests/test_indirect.py
python3 tests/test_custody.py
python3 tests/test_compiler_inputs.py
node tests/test-partition.mjs
rustc --edition=2021 -Dwarnings --test -Coverflow-checks=yes tests/observer.rs -o "$tmp/test-observer"
"$tmp/test-observer"
python3 tests/leases.py
python3 tests/covers.py
python3 tests/seals.py
python3 system/prepare.py
python3 tests/series.py
for record in checks/*/support-report.json; do
    python3 -B tests/support_report.py "$(dirname "$record")" | cmp - "$record"
done
python3 tests/test_readiness.py
python3 tests/verify.py | cmp - checks/verification.json
python3 tests/exchange.py | cmp - checks/exchange.json
python3 tests/sharing.py | cmp - checks/shared/results.json
python3 tests/handoff.py checks/handoff.json | cmp - checks/handoff.json
echo "Layout, handoff and recorded result sets match"
if (( $# )); then
    bash system/laws.sh
    python3 tests/series.py --programs
    node tests/processor.mjs
    node tests/claims.mjs
    node tests/joined.mjs
    python3 tests/transport.py
    node tests/intervals.mjs
    node tests/selection.mjs
    node tests/cursor.mjs
    node tests/bank.mjs
    node tests/fold.mjs
    node tests/scope.mjs
    node tests/producer-closure.mjs
    current=$(PYTHONPATH=tests python3 -c 'from series import current;print(current())')
    node tests/cohort.mjs "$current/continuation.json"
    node tests/test_support_projection.mjs "$current"
    rustc --edition=2021 -Dwarnings --test -Coverflow-checks=yes tests/cohort.rs -o "$tmp/test-cohort"
    "$tmp/test-cohort"
    python3 tests/origins.py
    bash tests/frontier.sh
    bash tests/walk.sh
    node tests/successors.mjs
    bash tests/recording.sh
    node tests/unit.mjs
    python3 tests/grants.py
    node tests/indexed.mjs
    node "$HARNESS/prism/obligations/demand.test.mjs"
    node "$HARNESS/prism/obligations/observation.test.mjs"
    node tests/traversal.mjs
    node tests/execution-allocation.mjs >target/proof/allocation.json
    node tests/execution.mjs target/proof/allocation.json
    cat tests/stripes.rs >target/proof/precision.rs
    node tests/precision.mjs >>target/proof/precision.rs
    rustc --edition=2021 -O -Coverflow-checks=yes target/proof/precision.rs -o target/proof/precision
    target/proof/precision
    node tests/archives.mjs
    lean -DwarningAsError=true -R tests -o target/proof/Indexed.olean tests/Indexed.lean
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Indexed
    lean -DwarningAsError=true -R tests -o target/proof/Joined.olean tests/Joined.lean | cmp - checks/joined-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Joined
    lean -DwarningAsError=true -R tests -o target/proof/Imports.olean tests/Imports.lean | cmp - checks/import-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Imports
    lean -DwarningAsError=true -R tests -o target/proof/Fields.olean tests/Fields.lean
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Fields
    lean -DwarningAsError=true -R tests -o target/proof/Alphabet.olean tests/Alphabet.lean | cmp - checks/alphabet-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Alphabet
    lean -DwarningAsError=true -R tests -o target/proof/Rows.olean tests/Rows.lean
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Rows
    lean -DwarningAsError=true -R tests -o target/proof/Placement.olean tests/Placement.lean
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Placement
    lean -DwarningAsError=true -R tests -o target/proof/Selection.olean tests/Selection.lean | cmp - checks/selection-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Selection
    lean -DwarningAsError=true -R tests -o target/proof/Moments.olean tests/Moments.lean | cmp - checks/moments-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Moments
    LEAN_PATH="$PWD/target/proof" lean -DwarningAsError=true -R tests -o target/proof/Cursor.olean tests/Cursor.lean | cmp - checks/cursor-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Cursor
    lean -DwarningAsError=true -R tests -o target/proof/Bank.olean tests/Bank.lean | cmp - checks/bank-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Bank
    lean -DwarningAsError=true -R tests -o target/proof/Fold.olean tests/Fold.lean | cmp - checks/fold-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Fold
    lean -DwarningAsError=true -R tests -o target/proof/Scope.olean tests/Scope.lean | cmp - checks/scope-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Scope
    lean -DwarningAsError=true -R tests -o target/proof/Frontier.olean tests/Frontier.lean | cmp - checks/frontier-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Frontier
    lean -DwarningAsError=true -R tests -o target/proof/Grant.olean tests/Grant.lean | cmp - checks/grant-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Grant
    lean -DwarningAsError=true -R tests -o target/proof/Custody.olean tests/Custody.lean | cmp - checks/custody-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Custody
    lean -DwarningAsError=true -R tests -o target/proof/Summary.olean tests/Summary.lean | cmp - checks/summary-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Summary
    lean -DwarningAsError=true -R tests -o target/proof/Publication.olean tests/Publication.lean | cmp - checks/publication-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Publication
    lean -DwarningAsError=true -R tests -o target/proof/Families.olean tests/Families.lean | cmp - checks/families-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Families
    lean -DwarningAsError=true -R tests -o target/proof/Coordinates.olean tests/Coordinates.lean | cmp - checks/coordinate-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Coordinates
    lean -DwarningAsError=true -R tests -o target/proof/Execution.olean tests/Execution.lean | cmp - checks/execution-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Execution
    lean -DwarningAsError=true -R tests -o target/proof/Support.olean tests/Support.lean | cmp - checks/support-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Support
    lean -DwarningAsError=true -R tests -o target/proof/Holds.olean tests/Holds.lean | cmp - checks/holds-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Holds
    bash tests/holds.sh
    python3 -B tests/families.py >target/proof/Instances.lean
    LEAN_PATH="$PWD/target/proof" lean -DwarningAsError=true -R target/proof -o target/proof/Instances.olean target/proof/Instances.lean
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Instances
    LEAN_PATH="$PWD/target/proof" lean -DwarningAsError=true -R tests -o target/proof/Magnitude.olean tests/Magnitude.lean | cmp - checks/magnitude-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Magnitude
    node tests/magnitude.mjs "$current" >target/proof/Exact.lean
    LEAN_PATH="$PWD/target/proof" lean -DwarningAsError=true -R target/proof -o target/proof/Exact.olean target/proof/Exact.lean
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Exact
    python3 -B tests/arithmetic_proof.py "$current" --export target/proof/plan.json | cmp - "$current/arithmetic.json"
    node tests/test-specialization.mjs target/proof/plan.json
    node tests/provider-authority.mjs "$current" target/proof/plan.json | cmp - "$current/authority.json"
    python3 -B tests/test_proof_families.py
    python3 -B tests/test_proof_plan.py
    python3 -B tests/test_register_laws.py "$current"
    python3 -B tests/test_trace_program.py "$current"
    node ../../prism/obligations/resolution.test.mjs
    LEAN_PATH="$PWD/target/proof" lean -DwarningAsError=true -R tests -o target/proof/Resolution.olean tests/Resolution.lean | cmp - checks/resolution-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Resolution
    lean -DwarningAsError=true -R tests -o target/proof/SharedBacking.olean tests/SharedBacking.lean | cmp - checks/backing-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose SharedBacking
    lean -DwarningAsError=true -R tests -o target/proof/Ancestry.olean tests/Ancestry.lean | cmp - checks/ancestry-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Ancestry
    lean -DwarningAsError=true -R tests -o target/proof/Walk.olean tests/Walk.lean | cmp - checks/walk-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Walk
    lean -DwarningAsError=true -R tests -o target/proof/Successors.olean tests/Successors.lean | cmp - checks/successors-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Successors
    lean -DwarningAsError=true -R tests -o target/proof/Precision.olean tests/Precision.lean | cmp - checks/precision-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Precision
    lean -DwarningAsError=true -R tests -o target/proof/Residues.olean tests/Residues.lean | cmp - checks/residue-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Residues
    LEAN_PATH="$PWD/target/proof" lean -DwarningAsError=true -R tests -o target/proof/Continuation.olean tests/Continuation.lean | cmp - checks/continuation-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Continuation
    lean -DwarningAsError=true -R tests -o target/proof/Scalars.olean tests/Scalars.lean | cmp - checks/scalar-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Scalars
    lean -DwarningAsError=true -R tests -o target/proof/Streams.olean tests/Streams.lean | cmp - checks/stream-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Streams
    lean -DwarningAsError=true -R tests -o target/proof/Evolution.olean tests/Evolution.lean | cmp - checks/evolution-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Evolution
    lean -DwarningAsError=true -R tests -o target/proof/Frames.olean tests/Frames.lean | cmp - checks/frames-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Frames
    lean -DwarningAsError=true -R tests -o target/proof/Processor.olean tests/Processor.lean | cmp - checks/processor-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Processor
    lean -DwarningAsError=true -R tests -o target/proof/Control.olean tests/Control.lean | cmp - checks/control-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Control
    lean -DwarningAsError=true -R tests -o target/proof/Transfers.olean tests/Transfers.lean | cmp - checks/transfers-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Transfers
    lean -DwarningAsError=true -R tests -o target/proof/Partition.olean tests/Partition.lean | cmp - checks/partition-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Partition
    lean -DwarningAsError=true -R tests -o target/proof/Observations.olean tests/Observations.lean | cmp - checks/observations-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Observations
    lean -DwarningAsError=true -R tests -o target/proof/Claims.olean tests/Claims.lean | cmp - checks/claims-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Claims
    lean -DwarningAsError=true -R tests -o target/proof/Queue.olean tests/Queue.lean | cmp - checks/queue-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Queue
    lean -DwarningAsError=true -R tests -o target/proof/Cover.olean tests/Cover.lean | cmp - checks/cover-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Cover
    lean -DwarningAsError=true -R tests -o target/proof/Intervals.olean tests/Intervals.lean | cmp - checks/interval-axioms.log
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Intervals
    rustc --edition 2021 --test tests/interrupts.rs -o target/test-interrupts
    target/test-interrupts
    lean -DwarningAsError=true -R tests -o target/proof/Packets.olean tests/Packets.lean
    LEAN_PATH="$PWD/target/proof" leanchecker --verbose Packets
    rustc --edition 2021 --test tests/protocol.rs -o target/test-protocol
    target/test-protocol
    rustc --edition 2021 --test tests/device.rs -o target/test-device
    target/test-device
fi
