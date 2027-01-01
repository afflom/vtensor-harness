#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
rustc --edition=2021 -Dwarnings -Coverflow-checks=yes --test -O tests/holds.rs -o "$tmp/holds"
"$tmp/holds"
# Expect the specific lifetime and move failures. A missing input or other
# unrelated compilation error cannot stand in for a rejected borrow.
export GUEST_HOLDS="$PWD/.local/system/holds.rs"
reject(){
    local error="$1"
    if rustc --edition=2021 --emit=metadata --error-format=json -o "$tmp/rejected" - 2>"$tmp/diagnostics"; then
        echo 'invalid loan admitted' >&2
        exit 1
    fi
    grep -q "\"code\":\"$error\"" "$tmp/diagnostics" || { cat "$tmp/diagnostics" >&2; exit 1; }
}
reject E0521 <<'RUST'
include!(env!("GUEST_HOLDS"));
fn main(){
    let mut saved=None;
    holds::Scope::open(true,true,true).lend(&[0],|data|saved=Some(data));
    println!("{saved:?}");
}
RUST
reject E0382 <<'RUST'
include!(env!("GUEST_HOLDS"));
fn main(){
    let read=holds::Scope::open(true,true,true);
    read.lend(&[0], |_|());
    read.lend(&[0], |_|());
}
RUST
rustc --edition=2021 --target wasm32-unknown-unknown --crate-type=cdylib -Cpanic=abort -O -o "$tmp/holds.wasm" - <<'RUST'
#![no_std]
#![allow(dead_code,unused_imports)]
include!(env!("GUEST_HOLDS"));
RUST
node tests/holds-wasm.mjs "$tmp/holds.wasm"
