#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")"
python3 snapshot.py
python3 model_controls.py
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R ../../../lib "$work/"
cp check.py "$work/"
cp contenders.ts.in "$work/"
cp control.ts.in "$work/app.ts"
cd "$work"
hull build . -o "$work/tester"
python3 check.py
cp contenders.ts.in app.ts
hull build . -o "$work/contenders"
./contenders
