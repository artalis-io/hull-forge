#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
root=$PWD
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R lib "$work/"
cp qualification/mcp.ts.in "$work/app.ts"
cd "$work"
hull build . -o "$root/forge-mcp"
mkdir run
cp "$root/forge-mcp" run/
cp "$root/scripts/forge-mcp.sh" run/
cd run
python3 "$root/scripts/capture-hull.py" --context build > forge-supervision.json
python3 "$root/qualification/mcp.py" "$root/scripts/capture-hull.py"
