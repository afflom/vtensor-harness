#!/bin/bash
# Keep the physical verdict and replay additional proof families even when
# the underlying obligation difference is nonempty. Never convert refusal
# or a failed reconstruction into a passing verification.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
current=$(PYTHONPATH=tests python3 -B -c 'from series import current;print(current())')
mkdir -p .local/qualification
tmp=$(mktemp -d .local/qualification/replay.XXXXXXXX)
finish() {
    status=$?
    if (( status == 0 )); then
        rm -r -- "$tmp"
    else
        echo "Prism qualification refused. Diagnostic files in $tmp" >&2
        # Deduplicate repeated evidence without dropping a failing execution.
        for file in "$tmp"/*; do
            [[ -f $file ]] || continue
            gzip -n -- "$file"
            key=$(sha256sum "$file.gz" | cut -d' ' -f1)
            object=".local/qualification/$key.gz"
            if ! ln "$file.gz" "$object" 2>/dev/null; then
                cmp "$file.gz" "$object"
                ln -f "$object" "$file.gz"
            fi
        done
    fi
}
trap finish EXIT
status=0
python3 -B tests/completion.py --image image/kernel.elf --launcher "$1" --complete \
    --words "$tmp/words" --agenda "$tmp/agenda.json" 2>&1 | tee "$tmp/completion.log" || status=$?
if (( status != 0 )); then
    grep -q '^Incomplete runtime\.' "$tmp/completion.log" || exit "$status"
fi
python3 -B tests/linked_proofs.py "$current" "$tmp/words" "$tmp/agenda.json" \
    > "$tmp/linked-proofs.json" 2>"$tmp/linked.log" || { cat "$tmp/linked.log" >&2; exit 1; }
cmp "$tmp/linked-proofs.json" "$current/linked-proofs.json"
echo "Replayed linked vector dependencies, launches and transition guards"
python3 -B tests/arithmetic_proof.py "$current" --live "$tmp/agenda.json" --export "$tmp/program.json" \
    > "$tmp/arithmetic.json" 2>"$tmp/program.log" || { cat "$tmp/program.log" >&2; exit 1; }
cmp "$tmp/arithmetic.json" "$current/arithmetic.json"
node tests/provider-authority.mjs "$current" "$tmp/program.json" >"$tmp/authority.json"
cmp "$tmp/authority.json" "$current/authority.json"
echo "Replayed provider authority and settlement"
python3 - "$tmp/arithmetic.json" <<'PY'
import json,sys
with open(sys.argv[1]) as stream:
    proof=json.load(stream)
program=proof['program']
print('Replayed Prism proof program.',program['open'],'unresolved,',program['leaves'],'independent inputs')
if proof['outstanding'] or program['open']:
    sys.exit('Incomplete runtime. Proof program has outstanding obligations.')
PY
exit "$status"
