#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
output="$PWD/forge-hs-project-tui"
cp -R lib "$work/"
cp qualification/hs-project-tui.ts.in "$work/app.ts"
cp qualification/terminal-fixture.ts.in "$work/fixture.in"
cp qualification/terminal.py "$work/test.py"
cd "$work"
hull build . -o "$output"
cp fixture.in app.ts
hull build . -o "$work/mock"
python3 test.py
