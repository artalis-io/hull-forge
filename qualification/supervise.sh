#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -eu
cd "$(dirname "$0")/.."
root=$PWD
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R lib "$work/"
cp qualification/supervise.ts.in "$work/app.ts"
mkdir "$work/tests"
cp qualification/test_disclosure.ts.in "$work/tests/test_disclosure.ts"
cd "$work"
hull test .
hull build . -o "$root/forge-supervise"
sed 's/workerCli/supervise/g;s#delegation/cli#supervisor/cli#' "$root/qualification/delegate-fixture.ts.in" > app.ts
hull build . -o "$work/mock"
python3 "$root/qualification/supervise.py" "$root/forge-supervise"
python3 "$root/qualification/supervisor-benchmark.py" --verify
