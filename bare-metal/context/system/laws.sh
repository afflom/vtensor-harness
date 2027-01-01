#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p target/proof .local/system
node tests/contract.mjs --stage
lean --version
lean -DwarningAsError=true -R tests -o target/proof/Demand.olean tests/Demand.lean >checks/proof.log
cat checks/proof.log
python3 -B - <<'PY'
import re
from pathlib import Path
proof=Path('checks/proof.log').read_text()
audit=dict(re.findall(r"'(?:Prism|Context)\.(\w+)' depends on axioms: \[([^\]]*)\]",proof))
for name in re.findall(r"'(?:Prism|Context)\.(\w+)' does not depend on any axioms",proof):
    if name in audit:raise ValueError('duplicate theorem')
    audit[name]=''
if set(audit)!={'signed_pairs','partial_contraction','unpack_dual','dual_product','dual_recovery','shared_preparation','same_reduction','minimal','unique','residency','no_rewrite','selected_order','working_set','expert_separation','split_registers','shared_update'} or any(set(filter(None,a.split(', ')))-{'Classical.choice','propext','Quot.sound'} for a in audit.values()):
    raise ValueError('missing theorem or unchecked assumption')
PY
LEAN_PATH="$PWD/target/proof" leanchecker --verbose Demand
for name in relation coordinates residency ownership paths strips selection corrections frames mapping; do
    rustc --test --edition 2021 "tests/$name.rs" -o "target/test-$name"
    "target/test-$name" > "checks/$name.log"
    cat "checks/$name.log"
done
python3 -B tests/layout.py
