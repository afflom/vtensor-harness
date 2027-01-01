#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
# Bind the new browser witness while retaining the upstream rollback and
# decoder verification procedure. No change to any native executable.
sed -e "s@from '../qualify-flows.mjs'@from './tools/qualify-flows.mjs'@" \
    -e "s@from '../leaf-contract.mjs'@from './tools/leaf-contract.mjs'@" \
    -e "s@from './verify.mjs'@from './tools/extent-team/verify.mjs'@" \
    -e 's@prism/pins@prism/extent-team@g' tools/pins/seal.mjs | node --input-type=module
