#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
RUSTFLAGS="-Ctarget-cpu=native" cargo build --locked --offline --release --bin prism-prefix
target/release/prism-prefix "$1" "$2"
