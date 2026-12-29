#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 -B system/emit.py
RUSTFLAGS="-Ctarget-cpu=native" cargo build --locked --offline --release --bin prism-chat
