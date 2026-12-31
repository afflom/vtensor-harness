#!/bin/bash
# Topology probes must not claim or populate a guest's observation file.
set -eu
for argument; do
    if [[ $argument == -kernel ]]; then
        exec "$PRISM_QEMU" "$@" -plugin "$PRISM_OBSERVER"
    fi
done
exec "$PRISM_QEMU" "$@"
