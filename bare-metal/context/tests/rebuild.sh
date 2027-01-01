#!/bin/bash
# Recompile with no prior object files or generated Rust in the second tree.
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONDONTWRITEBYTECODE=1 HARNESS="${HARNESS:-$(realpath ../..)}"
if (( $# )) && [[ $# != 2 || $1 != --link || -e $2 ]]; then
    echo 'expected a fresh --link destination' >&2
    exit 2
fi
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
ln -s "$(realpath "$HARNESS/prism")" "$root/prism"
mkdir -p "$root/src/prism"
ln -s "$HARNESS/src/prism/intent.mjs" "$root/src/prism/intent.mjs"
tmp="$root/bare-metal"
mkdir -p "$tmp/context/.local/system" "$tmp/.local"
cp -R ../inputs ../src "$tmp/"
cp -R checks system examples tests src Cargo.toml Cargo.lock lean-toolchain index.py inputs.py checkpoint.json "$tmp/context/"
if [[ -d ../.local/sysroot ]]; then
    ln -s "$(realpath ../.local/sysroot)" "$tmp/.local/sysroot"
fi
# Reuse only source specifications, never a precompiled selector table.
# Both readers authenticate these bytes again inside the clean build.
PYTHONPATH=tests:system python3 -B - "$tmp/.local" <<'INPUTS'
from pathlib import Path
from shutil import copyfile
import sys
from import_sail import MODEL,FILES,verify
from encoding import DATABASE,acle
verify()
acle()
source=MODEL.parents[1]
target=Path(sys.argv[1])
for path in [*(MODEL/name for name in FILES),source/('acle-'+DATABASE+'.tsv')]:
    local=target/path.relative_to(source)
    local.parent.mkdir(parents=True,exist_ok=True)
    copyfile(path,local)
INPUTS
cp .local/*.bin .local/*.pages "$tmp/context/.local/"
cp .local/system/image.pages "$tmp/context/.local/system/"
(
    cd "$tmp/context"
    python3 system/prepare.py
    python3 inputs.py
    node tests/contract.mjs --stage
    bash system/build.sh
    mv target/aarch64-unknown-none/release/objects.tar "$tmp/objects.tar"
    python3 tests/relink.py "$tmp/objects.tar"
    if (( $# )); then
        PYTHONPATH=tests python3 -B - <<'INPUTS'
from compiler_inputs import check, read
from series import current
root=current()
check(root,read(root/'compiler-inputs.json'),['guest'])
INPUTS
        exit 0
    fi
    rustc --edition=2021 --test -O -Dwarnings -Coverflow-checks=yes tests/ingress.rs -o "$tmp/ingress"
    "$tmp/ingress" --nocapture
    python3 tests/test_control.py --linked
    python3 tests/origins.py --linked
    python3 tests/assignments.py
    python3 tests/programs.py
    python3 tests/registers.py --rebuild
)
for file in .local/system/virt.ld .local/system/*.rs .local/system/continuation.json .local/system/profiles.json image/{identity,kernel.elf,layout.json}; do
    cmp "$file" "$tmp/context/$file"
done
echo "Matched emitted Rust, linked AArch64 firmware, descriptor and layout"
if (( $# )); then
    mv "$tmp/objects.tar" "$2"
    exit 0
fi
# First establish byte identity. Release verification must then admit
# those same newly built artifacts, including the processor workflow.
(cd "$tmp/context" && python3 tests/series.py --linked)
