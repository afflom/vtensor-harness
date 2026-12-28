#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
build=$(realpath "${1:?prepared wllama build}")
result=$(realpath "${2:?empty private output directory}")
test -d "$result" && test -z "$(ls -A "$result")"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
python3 tools/prediction-control.py "$build" "$work/variant"
for law in stream residual;do
    dir="$work/$law"
    mkdir -m 700 "$dir" "$dir.native"
    if [[ "$law" == residual ]];then
        LD_LIBRARY_PATH="$work/variant" bash tools/trace-prediction.sh "$dir.native"
    else
        env -u LD_LIBRARY_PATH bash tools/trace-prediction.sh "$dir.native"
    fi
    args=("$build" "$dir.native" "$law" "$dir")
    node tools/prediction-trial.mjs "${args[@]}" save > "$dir.save"
    node tools/prediction-trial.mjs "${args[@]}" resume < "$dir.save" > "$result/$law.json"
    cmp "$result/$law.json" "prism/prediction-$law.json"
done
node test/prediction.test.mjs
