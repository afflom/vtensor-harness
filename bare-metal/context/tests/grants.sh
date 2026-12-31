#!/bin/bash
# Isolated diagnostic only. Never install this probe, issue a receipt for
# it, or use its timing as a measurement of the qualified binaries.
set -euo pipefail
cd "$(dirname "$0")/.."
e=$(realpath "${1:?comparison directory}")
volume=$(realpath "${2:?read-only image}")
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
work="$tmp/context"
mkdir -p "$work/.local/system"
cp -R src Cargo.toml Cargo.lock "$work"
ln -s "$PWD/../src" "$tmp/src"
ln -s "$PWD"/.local/{products,*.rs,*.bin} "$work/.local/"
for file in .local/system/*; do
    if [[ $file != .local/system/residency.rs ]]; then ln -s "$PWD/$file" "$work/.local/system/"; fi
done
python3 - "$work" <<'PY'
from pathlib import Path
import sys
file=Path('.local/system/residency.rs')
source=file.read_text()
start='pub fn settle(&mut self,capacity:usize){'
assert source.count(start)==1
sample='eprintln!("GRANT {} {}", self.charged,capacity);'
(Path(sys.argv[1])/file).write_text(source.replace(start,start+sample))
PY
RUSTFLAGS="-Ctarget-cpu=native" cargo build --locked --offline --release --manifest-path "$work/Cargo.toml" --bin prism-chat
python3 - "$e" "$volume" "$work/target/release/prism-chat" <<'PY'
from pathlib import Path
import json,re,subprocess,sys
e,image,probe=map(Path,sys.argv[1:])
case=json.loads((e/'result.json').read_bytes())['stream']['candidate']
ram,extra=divmod(case['privateBytes'],1<<20)
assert not extra
text=Path('checks/shared/raw.txt').read_text().strip()
run=subprocess.run([probe,'--image',image,'--raw','--trace','--ram',str(ram),
                    '--tokens',str(len(case['scoreDigests']))],
                   input=(text+'\n/quit\n').encode(),capture_output=True,check=True)
assert run.stdout==(e/'host.out').read_bytes()
trace=run.stderr.decode()
def observations(s):
    return re.findall(r'^prediction .+$',s,re.M)
assert observations(trace)==observations((e/'host.log').read_text()) and observations(trace)
grants=[tuple(map(int,x)) for x in re.findall(r'^GRANT (\d+) (\d+)$',trace,re.M)]
assert grants
print('observed (charge, capacity)',grants)
print('settlements',len(grants),'partial',sum(0<c<b for b,c in grants),'clears',sum(0==c<b for b,c in grants))
PY
