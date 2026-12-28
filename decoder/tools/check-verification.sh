#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
build=$(realpath "${1:?prepared wllama build}")
out=$(realpath "${2:?empty private output directory}")
test -d "$out" && test -z "$(ls -A "$out")"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
python3 tools/prediction-control.py "$build" "$work/lib"
ggml=.local/build/native
lib=$(realpath "$ggml/build/bin")
g++ -std=c++20 -O2 -I"$ggml/llama.cpp/ggml/include" -I"$ggml/llama.cpp/include" tools/vocabulary-reference.cpp -Wl,--no-as-needed -L"$lib" -Wl,-rpath,"$lib" -lllama -lggml -lggml-base -o "$work/vocab"
first=$(node --input-type=module -e 'import {filenames} from "./tools/probe-browser.mjs"; console.log(filenames[0])')
"$work/vocab" "$first" >"$work/vocab.bin" 2>"$work/vocab.log"

for name in branch control;do
    node --input-type=module - "$name" > "$work/input" <<'NODE'
import data from './prism/decisions.json' with {type:'json'};
process.stdout.write(data[process.argv[2]].direct.prompt);
NODE
    dir="$work/$name"
    mkdir "$dir"
    LD_LIBRARY_PATH="$work/lib" bash tools/trace-verification.sh "$dir" "$work/input"
    args=("$build" "$dir" "$work/vocab.bin" residual)
    for mode in direct verified;do
        node tools/verification-trial.mjs "${args[@]}" "$mode" > "$out/$name-residual-$mode.json"
    done
    if [[ "$name" == branch ]];then
        node tools/verification-trial.mjs "${args[@]}" eager > "$out/branch-residual-eager.json"
        node tools/verification-trial.mjs "${args[@]}" verified > "$out/repeat.json"
        mkdir "$work/store"
        node tools/verification-trial.mjs "${args[@]}" verified save "$work/store" > "$out/save.json"
        node tools/verification-trial.mjs "${args[@]}" verified resume "$work/store" < "$out/save.json" > "$out/resume.json"
        node tools/verification-choice.mjs "$build" "$dir" "$work/vocab.bin" "$out/branch-residual-direct.json" "$out/repeat.json" > "$out/selected.json"
    fi
done
node tools/decision-report.mjs "$out" > "$out/decisions.json"
node test/verification.test.mjs "$out/decisions.json"
