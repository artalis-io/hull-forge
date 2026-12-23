#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Build the actual worker with a private synthetic provider and no host grant.
set -eu
dest=${1:?absolute output path}
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
HULL_STATE_DIR="$stage" hull stage-forge.ts -d :memory: -- --mcp-worker
sed -e 's/Changed a.ts/Changed a.ts:1, see a.ts:81/' -e 's/workerCli/listen/g' -e 's|lib/delegation/cli.ts|lib/standalone/worker.ts|' \
    -e 's/"hull\/db@1"/"hull\/fs@1", "hull\/db@1"/' -e 's/env: \[/fs: { read: ["."] }, env: [/' \
    qualification/delegate-fixture.ts.in > "$stage/src/app.ts"
hull build "$stage/src" -o "$dest"
