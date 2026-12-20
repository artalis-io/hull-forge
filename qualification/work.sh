#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
root=$PWD
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R lib "$work/"
cp qualification/work.ts.in "$work/app.ts"
cd "$work"
hull build . -o "$root/forge-work"
cp "$root/qualification/delegate-fixture.ts.in" app.ts
hull build . -o "$work/mock"
python3 "$root/qualification/work.py" "$root/forge-work"
