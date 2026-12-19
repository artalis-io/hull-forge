#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
# Build the outbound profile independently of the offline pilot.
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R lib "$work/"
cp qualification/herding.ts.in "$work/app.ts"
mkdir "$work/tests"
cp qualification/test_herding.ts.in "$work/tests/test_herding.ts"
output="$PWD/forge-hs"
cd "$work"
hull test .
hull build . -o "$output"
cd "$(dirname "$output")"
rc=0
HSCLI_API_HOST=example.invalid "$output" --hs --models </dev/null > "$work/missing" || rc=$?
test "$rc" = 1
grep -q '"code":"missing_key"' "$work/missing"
echo 'PASS packaged gateway rejects empty credentials'
