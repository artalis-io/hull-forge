#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
dest=${1:?provide an output directory}
mkdir -p "$dest"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
build() {
    mkdir "$stage/$1"
    HULL_STATE_DIR="$stage/$1" hull stage-forge.ts -d :memory: -- "$2"
    hull build "$stage/$1/src" -o "$stage/$1/$1"
    install -m 755 "$stage/$1/$1" "$dest/$1"
}
build forge-mcp --mcp
build forge-mcp-jobs --mcp-jobs
build forge-mcp-worker --mcp-worker
build forge-mcp-recover --mcp-recover
install -m 755 scripts/forge-codex.sh "$dest/forge-codex"
