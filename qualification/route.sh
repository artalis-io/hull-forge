#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
root=$PWD
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R lib "$work/"
cp qualification/route.ts.in "$work/app.ts"
cd "$work"
hull build . -o "$root/forge-route"
cd "$root"
python3 qualification/route.py
