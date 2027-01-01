#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?compiled candidate tree}")
out=$work/results
image=esm/wasm/wllama.wasm
node tools/grid-step/image.mjs "$work/control/$image" "$work/candidate/$image" > "$out/images.json"
for file in "$work/control/$image" "$work/candidate/$image";do
  digest=$(sha256sum "$file"|cut -d' ' -f1)
  wasm-tools print "$file"| LC_ALL=C awk -v digest="$digest" '
    $1 ~ /[.]relaxed_/ {counts[$1]++}
    END {for(op in counts) print digest, op, counts[op]}'
done | jq -Rn '[inputs|split(" ")]|group_by(.[0])|map({module:.[0][0],instructions:(map({key:.[1],value:(.[2]|tonumber)})|from_entries)})' > "$out/features.json"
source <(sed -n '/^node .*rows.mjs/p' tools/column-domain/measure.sh)
source <(sed -n '/^node .*scales.mjs/p;/^bash .*inspect.sh/p' tools/linear-use/measure.sh)
node --experimental-wasm-jspi --js-float16array tools/residual/scales.mjs "$work/candidate" "$work/control/$image" "$work/candidate/$image" > "$out/shared.json"
bash tools/linear-use/inspect.sh "$work"
node --experimental-wasm-jspi tools/grid-step/producer.mjs "$work/control/$image" "$work/candidate/$image" >"$out/producer.json"
node tools/grid-step/verify.mjs "$out" numerical
source <(sed -n '/^for task/,$p' tools/column-domain/measure.sh | sed 's@tools/grid-index/trial.mjs@tools/residual/bind.mjs@')
