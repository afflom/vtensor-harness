#!/usr/bin/env bash
# Build the reference and both candidates from the same pinned native recipe. No serving switches.
set -euo pipefail
cd "$(dirname "$0")/.."
dir=.local/radix
mkdir -p "$dir"
bash tools/check-radix.sh | tee "$dir/check.json"
bash tools/build-packed.sh residency
library=.local/packed/provider/release/libvtensor_backend.so
cp "$library" "$dir/reference.so"
# Retain the packed build's exact compiler flags, crate paths and stamps.
test "$(grep -cxF 'source .local/packed/price.sh' .local/packed/build.sh)" = 1
sed 's@^source .local/packed/price.sh$@source .local/radix/price.sh@' .local/packed/build.sh > "$dir/build.sh"
cp .local/packed/price.sh "$dir/price.sh"
echo 'source tools/stage-radix.sh' >> "$dir/price.sh"
bash "$dir/build.sh"
cp "$library" "$dir/revised.so"
# A second comparison changes only the price of observed source service.
echo 'source tools/stage-service.sh' >> "$dir/price.sh"
bash "$dir/build.sh"
cp "$library" "$dir/service.so"
