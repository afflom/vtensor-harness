#!/bin/bash
# Reconstruct only the archived test subject. No historical code enters
# the production image. Match individual releases as well as total charges.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
python3 - "$tmp" <<'PY'
from pathlib import Path
import json,sys
d=Path(sys.argv[1])
archive=json.loads(Path("checks/ratio/recording.json").read_bytes())
adapter="src/reuse.rs"
unit=".local/system/residency.rs"
include='include!("../'+unit+'");'
marker="let input=self.inputs.get_mut(&key).unwrap();"
probe="""
#[cfg(observe)]
{
    let Operator::Matrix(i)=base else {unreachable!()};
    let Key::Dense(owner)=&key else {unreachable!()};
    println!("release {} {}",owner[0],i);
}
"""
for name,read in [('whole',archive.__getitem__),('cut',lambda p:Path(p).read_text())]:
    source=read(adapter).replace('//!','//')
    body=read(unit)
    assert source.count(include)==1
    for target,listener in [
        (marker,probe),
        ('let l_benefit=', '#[cfg(observe)] crate::comparison();'),
        ('let mut ranks=ranks.into_iter()', '#[cfg(observe)] crate::coordinates(ranks.len());'),
    ]:
        assert body.count(target)==1
        body=body.replace(target,listener+target)
    (d/(name+'.rs')).write_text(source.replace(include,body))
PY
build(){
    REALIZATION="$tmp/$1.rs" rustc --edition=2021 -O -Coverflow-checks=yes --cfg subject "${@:3}" tests/settlement.rs -o "$tmp/$2"
}
for name in whole cut;do
    build "$name" "$name-trace" --cfg observe
    echo "$name"
    "$tmp/$name-trace" > "$tmp/$name.log"
done
cmp "$tmp/whole.log" "$tmp/cut.log"
echo "Matched $(grep -c '^release ' "$tmp/cut.log") ordered withdrawals across $(grep -c '^settled ' "$tmp/cut.log") settlements"
if (( $# ));then
    test "$#" -eq 2
    for name in whole cut;do build "$name" "$name";done
    for name in whole cut cut whole;do
        echo "$name"
        "$tmp/$name" "$@"
    done
fi
