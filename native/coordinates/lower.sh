# Resolve the production identities before accepting the physical adapters.
node native/coordinates/authority.mjs "$tree" > "$base/coordinates.json"
patch --batch --fuzz=0 -d "$tree/crates/conformance" -p1 < native/coordinates/import.diff
cp native/coordinates/coordinates.rs "$src/"
patch --batch --fuzz=0 -d "$src" -p1 < native/coordinates/runner.diff
