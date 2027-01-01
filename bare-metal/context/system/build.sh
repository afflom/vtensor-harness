#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
python3 system/emit.py
if [ -d ../.local/sysroot ]; then root="--sysroot=$PWD/../.local/sysroot";else root="";fi
export CARGO_TARGET_AARCH64_UNKNOWN_NONE_RUSTFLAGS="$root -Ctarget-feature=+sha2,+dotprod"
archive=target/aarch64-unknown-none/release/objects.tar
cargo rustc --locked --offline --release --target aarch64-unknown-none --features system-image --bin prism-image -- -C link-arg=-T.local/system/virt.ld -C link-arg=--reproduce="$archive"
python3 -B system/construct.py "$archive" image
