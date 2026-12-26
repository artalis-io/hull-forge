#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
HULL_STATE_DIR="$stage" hull stage-forge.ts -d :memory: -- --mcp-jobs
mkdir -p "$stage/src/tests"
cp qualification/test_mcp_queue.ts.in "$stage/src/tests/test_mcp_queue.ts"
hull test "$stage/src"
